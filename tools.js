const { Markup } = require("telegraf");
const { pool } = require("./database");

const B = value => "<b>" + String(value) + "</b>";
const TOOL_KEY = "auto_approve_join_requests";

function entryKeyboard() {
  return Markup.inlineKeyboard([[
    Markup.button.callback("🛠️ 𝗖𝗛𝗡𝗟 & 𝗚𝗥𝗣𝗦 𝗧𝗢𝗢𝗟𝗦", "TOOLS:OPEN")
  ]]);
}

function listKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("⚙️ 𝗔𝗨𝗧𝗢 𝗔𝗣𝗣𝗥𝗢𝗩𝗘 𝗝𝗢𝗜𝗡 𝗥𝗘𝗤𝗨𝗘𝗦𝗧𝗦", "TOOLS:AUTO")],
    [Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "TOOLS:BACK")]
  ]);
}

function autoKeyboard(username) {
  return Markup.inlineKeyboard([
    [
      Markup.button.url(
        "➕ 𝗔𝗗𝗗 𝗧𝗢 𝗖𝗛𝗔𝗡𝗡𝗘𝗟",
        `https://t.me/${username}?startchannel&admin=invite_users`
      ),
      Markup.button.url(
        "➕ 𝗔𝗗𝗗 𝗧𝗢 𝗚𝗥𝗢𝗨𝗣",
        `https://t.me/${username}?startgroup&admin=invite_users`
      )
    ],
    [Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "TOOLS:OPEN")]
  ]);
}

function permissionKeyboard(chatId) {
  return Markup.inlineKeyboard([[
    Markup.button.callback(
      "🔄 𝗖𝗛𝗘𝗖𝗞 𝗣𝗘𝗥𝗠𝗜𝗦𝗦𝗜𝗢𝗡𝗦",
      `TOOLS:CHECK:${chatId}`
    )
  ]]);
}

function permissionMessage() {
  return B("Please allow this permission:") +
    "\n𝗜𝗡𝗩𝗜𝗧𝗘 𝗨𝗦𝗘𝗥𝗦";
}

async function saveSetting(chatId, enabled, userId = null) {
  await pool.query(`
    INSERT INTO gph_tool_settings
      (chat_id, tool_key, enabled, updated_by)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (chat_id, tool_key)
    DO UPDATE SET
      enabled = EXCLUDED.enabled,
      updated_by = COALESCE(EXCLUDED.updated_by, gph_tool_settings.updated_by),
      updated_at = NOW()
  `, [String(chatId), TOOL_KEY, enabled, userId ? String(userId) : null]);
}

async function botCanApprove(ctx, chatId) {
  const me = await ctx.telegram.getMe();
  const member = await ctx.telegram.getChatMember(chatId, me.id);

  return member.status === "administrator" &&
    member.can_invite_users === true;
}

async function userIsChatAdmin(ctx, chatId, userId) {
  const member = await ctx.telegram.getChatMember(chatId, userId);
  return member.status === "creator" || member.status === "administrator";
}

async function sendPermissionPrompt(ctx, userId, chatId) {
  try {
    await ctx.telegram.sendMessage(
      userId,
      permissionMessage(),
      {
        parse_mode: "HTML",
        ...permissionKeyboard(chatId)
      }
    );
  } catch (err) {
    console.error("[TOOLS PERMISSION DM]", err.message);
  }
}

function registerTools(bot) {
  bot.command("tools", ctx => ctx.reply(
    B("🛠️ CHNL & GRPS TOOLS") + "\n\n" +
    B("Explore tools for managing your Telegram channels and groups."),
    { parse_mode: "HTML", ...entryKeyboard() }
  ));

  bot.action("TOOLS:OPEN", async ctx => {
    await ctx.answerCbQuery();
    return ctx.editMessageText(
      B("🛠️ CHANNEL & GROUP TOOLS") + "\n\n" +
      B("Select an available tool."),
      { parse_mode: "HTML", ...listKeyboard() }
    );
  });

  bot.action("TOOLS:BACK", async ctx => {
    await ctx.answerCbQuery();
    return ctx.editMessageText(
      B("🛠️ CHNL & GRPS TOOLS") + "\n\n" +
      B("Explore tools for managing your Telegram channels and groups."),
      { parse_mode: "HTML", ...entryKeyboard() }
    );
  });

  bot.action("TOOLS:AUTO", async ctx => {
    await ctx.answerCbQuery();

    try {
      const me = await ctx.telegram.getMe();

      return ctx.editMessageText(
        B("⚙️ AUTO APPROVE JOIN REQUESTS") + "\n\n" +
        B("Automatically approves new join requests in the selected channel or group.") +
        "\n\n" +
        B("Choose where you want to add the bot:"),
        {
          parse_mode: "HTML",
          ...autoKeyboard(me.username)
        }
      );
    } catch (err) {
      console.error("[TOOLS OPEN AUTO]", err.message);
      return ctx.reply(B("Could not open this tool. Please try again."));
    }
  });

  bot.action(/^TOOLS:CHECK:(-?\d+)$/, async ctx => {
    const chatId = ctx.match[1];

    try {
      if (!(await userIsChatAdmin(ctx, chatId, ctx.from.id))) {
        return ctx.answerCbQuery(
          "Only a channel or group administrator can check this permission.",
          { show_alert: true }
        );
      }

      if (!(await botCanApprove(ctx, chatId))) {
        await ctx.answerCbQuery("Permission is still missing.");
        return ctx.editMessageText(
          permissionMessage(),
          {
            parse_mode: "HTML",
            ...permissionKeyboard(chatId)
          }
        );
      }

      await saveSetting(chatId, true, ctx.from.id);
      await ctx.answerCbQuery("Permission verified!");

      return ctx.editMessageText(
        B("✅ AUTO APPROVE IS ACTIVE") + "\n\n" +
        B("The required permission has been verified. Join requests will now be automatically approved."),
        { parse_mode: "HTML" }
      );
    } catch (err) {
      console.error("[TOOLS CHECK]", err.message);
      try {
        await ctx.answerCbQuery("Could not check permissions. Please try again.");
      } catch (_) {}
    }
  });

  bot.on("my_chat_member", async ctx => {
    const update = ctx.update && ctx.update.my_chat_member;
    if (!update || !update.chat || !update.new_chat_member) return;

    const chat = update.chat;
    const newMember = update.new_chat_member;
    const status = newMember.status;

    if (!["channel", "group", "supergroup"].includes(chat.type)) return;

    try {
      if (status === "left" || status === "kicked") {
        await saveSetting(chat.id, false, update.from && update.from.id);
        return;
      }

      if (!["member", "administrator"].includes(status)) return;

      if (status === "administrator" && newMember.can_invite_users === true) {
        await saveSetting(chat.id, true, update.from && update.from.id);

        try {
          await ctx.telegram.sendMessage(
            update.from.id,
            B("✅ AUTO APPROVE IS ACTIVE") + "\n\n" +
            B("The bot has the required permission. Join requests will now be automatically approved."),
            { parse_mode: "HTML" }
          );
        } catch (err) {
          console.error("[TOOLS ACTIVATION DM]", err.message);
        }

        return;
      }

      if (update.from && update.from.id) {
        await saveSetting(chat.id, false, update.from.id);
        await sendPermissionPrompt(ctx, update.from.id, chat.id);
      }
    } catch (err) {
      console.error("[TOOLS MEMBERSHIP UPDATE]", err.message);
    }
  });

  bot.command("autoapprove_on", async ctx => {
    if (!ctx.chat || !["group", "supergroup"].includes(ctx.chat.type)) {
      return ctx.reply(B("This command can only be used inside a group."));
    }

    try {
      if (!(await userIsChatAdmin(ctx, ctx.chat.id, ctx.from.id))) {
        return ctx.reply(B("Only a group administrator can enable this tool."));
      }

      if (!(await botCanApprove(ctx, ctx.chat.id))) {
        return ctx.reply(
          permissionMessage(),
          { parse_mode: "HTML" }
        );
      }

      await saveSetting(ctx.chat.id, true, ctx.from.id);
      return ctx.reply(B("✅ AUTO APPROVE IS ACTIVE"));
    } catch (err) {
      console.error("[TOOLS ENABLE]", err.message);
      return ctx.reply(B("Could not enable the tool. Please try again."));
    }
  });

  bot.command("autoapprove_off", async ctx => {
    if (!ctx.chat || !["group", "supergroup"].includes(ctx.chat.type)) {
      return ctx.reply(B("This command can only be used inside a group."));
    }

    try {
      if (!(await userIsChatAdmin(ctx, ctx.chat.id, ctx.from.id))) {
        return ctx.reply(B("Only a group administrator can disable this tool."));
      }

      await saveSetting(ctx.chat.id, false, ctx.from.id);
      return ctx.reply(B("⏸️ AUTO APPROVE JOIN REQUESTS DISABLED"));
    } catch (err) {
      console.error("[TOOLS DISABLE]", err.message);
      return ctx.reply(B("Could not disable the tool. Please try again."));
    }
  });

  bot.on("chat_join_request", async ctx => {
    const request = ctx.update && ctx.update.chat_join_request;
    if (!request || !request.chat || !request.from) return;

    try {
      const result = await pool.query(`
        SELECT enabled FROM gph_tool_settings
        WHERE chat_id = $1 AND tool_key = $2
        LIMIT 1
      `, [String(request.chat.id), TOOL_KEY]);

      if (result.rows[0]?.enabled !== true) return;

      await ctx.telegram.approveChatJoinRequest(
        request.chat.id,
        request.from.id
      );

      console.log("[TOOLS] Join request approved:", request.chat.id);
    } catch (err) {
      console.error("[TOOLS JOIN REQUEST]", err.message);
    }
  });
}

module.exports = registerTools;
