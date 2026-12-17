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
  return B("⚠️ PERMISSION REQUIRED") + "\n\n" +
    B("To activate Auto Approve Join Requests, grant the bot this administrator permission:") +
    "\n\n" +
    B("Invite Users") +
    "\n\n" +
    B("Once granted, select Check Permissions below.");
}

function activeMessage() {
  return B("✅ AUTO APPROVE IS ACTIVE") + "\n\n" +
    B("The required permission has been verified. New join requests will now be handled automatically.");
}

function waitingMessage() {
  return B("⏳ PERMISSION NOT DETECTED") + "\n\n" +
    B("The required administrator permission is not available yet. Grant Invite Users to the bot, then check again.");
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

async function saveSetupSession(userId, privateChatId, messageId) {
  await pool.query(`
    INSERT INTO gph_tool_sessions
      (user_id, private_chat_id, message_id, updated_at)
    VALUES ($1, $2, $3, NOW())
    ON CONFLICT (user_id)
    DO UPDATE SET
      private_chat_id = EXCLUDED.private_chat_id,
      message_id = EXCLUDED.message_id,
      updated_at = NOW()
  `, [String(userId), String(privateChatId), messageId]);
}

async function getSetupSession(userId) {
  const result = await pool.query(`
    SELECT private_chat_id, message_id
    FROM gph_tool_sessions
    WHERE user_id = $1
    LIMIT 1
  `, [String(userId)]);

  return result.rows[0] || null;
}

async function updateSetupMessage(ctx, userId, message, extra = {}) {
  const session = await getSetupSession(userId);
  if (!session) {
    console.warn("[TOOLS] No saved setup message for user:", userId);
    return false;
  }

  await ctx.telegram.editMessageText(
    session.private_chat_id,
    Number(session.message_id),
    undefined,
    message,
    { parse_mode: "HTML", ...extra }
  );

  return true;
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

function toolsWelcomeMessage() {
  return B("𝗘𝗫𝗣𝗟𝗢𝗥𝗘 𝗧𝗘𝗟𝗘𝗚𝗥𝗔𝗠 𝗧𝗢𝗢𝗟𝗦") + "\n\n" +
    B("Welcome to 𝗚𝗢𝗟𝗗 𝗣𝗜𝗣𝗦 𝗛𝗨𝗡𝗧𝗘𝗥 (𝗚𝗣𝗛)!") + "\n\n" +
    B("Explore useful Telegram tools for managing your channels and groups and automating everyday tasks.") + "\n\n" +
    B("More tools and features will be added soon. Stay tuned!");
}

function registerTools(bot) {
  bot.command("tools", ctx => ctx.reply(
    toolsWelcomeMessage(),
    { parse_mode: "HTML", ...entryKeyboard() }
  ));

  bot.action("TOOLS:OPEN", async ctx => {
    await ctx.answerCbQuery();
    return ctx.editMessageText(
      "<b>𝗘𝗫𝗣𝗟𝗢𝗥𝗘 𝗧𝗘𝗟𝗘𝗚𝗥𝗔𝗠 𝗧𝗢𝗢𝗟𝗦</b>" + "\n\n" +
      B("Select a tool to continue."),
      { parse_mode: "HTML", ...listKeyboard() }
    );
  });

  bot.action("TOOLS:BACK", async ctx => {
    await ctx.answerCbQuery();
    return ctx.editMessageText(
      toolsWelcomeMessage(),
      { parse_mode: "HTML", ...entryKeyboard() }
    );
  });

  bot.action("TOOLS:AUTO", async ctx => {
    await ctx.answerCbQuery();

    try {
      const me = await ctx.telegram.getMe();
      const message = ctx.callbackQuery.message;

      await saveSetupSession(
        ctx.from.id,
        ctx.chat.id,
        message.message_id
      );

      return ctx.editMessageText(
        B("⚙️ AUTO APPROVE JOIN REQUESTS") + "\n\n" +
        B("Automatically manage new join requests in your selected channel or group.") +
        "\n\n" +
        B("Select where you want to add the bot:"),
        {
          parse_mode: "HTML",
          ...autoKeyboard(me.username)
        }
      );
    } catch (err) {
      console.error("[TOOLS OPEN AUTO]", err.message);
      return ctx.editMessageText(
        B("Unable to open this tool. Please try again."),
        { parse_mode: "HTML", ...listKeyboard() }
      );
    }
  });

  bot.action(/^TOOLS:CHECK:(-?\d+)$/, async ctx => {
    const chatId = ctx.match[1];

    try {
      if (!(await userIsChatAdmin(ctx, chatId, ctx.from.id))) {
        return ctx.answerCbQuery(
          B("Only a channel or group administrator can verify this permission."),
          { show_alert: true }
        );
      }

      if (!(await botCanApprove(ctx, chatId))) {
        await ctx.answerCbQuery(B("Permission has not been detected yet."));
        return ctx.editMessageText(
          waitingMessage(),
          {
            parse_mode: "HTML",
            ...permissionKeyboard(chatId)
          }
        );
      }

      await saveSetting(chatId, true, ctx.from.id);
      await ctx.answerCbQuery(B("Permission verified successfully."));

      return ctx.editMessageText(
        activeMessage(),
        { parse_mode: "HTML" }
      );
    } catch (err) {
      console.error("[TOOLS CHECK]", err.message);
      try {
        await ctx.answerCbQuery(
          B("Unable to verify permissions. Please try again."),
          { show_alert: true }
        );
      } catch (_) {}
    }
  });

  bot.on("my_chat_member", async ctx => {
    const update = ctx.update && ctx.update.my_chat_member;
    if (!update || !update.chat || !update.new_chat_member) return;

    const chat = update.chat;
    const newMember = update.new_chat_member;
    const status = newMember.status;
    const addedBy = update.from && update.from.id;

    if (!["channel", "group", "supergroup"].includes(chat.type)) return;

    try {
      if (status === "left" || status === "kicked") {
        await saveSetting(chat.id, false, addedBy);
        return;
      }

      if (!["member", "administrator"].includes(status)) return;

      if (status === "administrator" && newMember.can_invite_users === true) {
        await saveSetting(chat.id, true, addedBy);

        if (addedBy) {
          try {
            await updateSetupMessage(
              ctx,
              addedBy,
              activeMessage()
            );
          } catch (err) {
            console.error("[TOOLS UPDATE ACTIVE MESSAGE]", err.message);
          }
        }

        return;
      }

      await saveSetting(chat.id, false, addedBy);

      if (addedBy) {
        try {
          await updateSetupMessage(
            ctx,
            addedBy,
            permissionMessage(),
            permissionKeyboard(chat.id)
          );
        } catch (err) {
          console.error("[TOOLS UPDATE PERMISSION MESSAGE]", err.message);
        }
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
        return ctx.reply(permissionMessage(), { parse_mode: "HTML" });
      }

      await saveSetting(ctx.chat.id, true, ctx.from.id);
      return ctx.reply(activeMessage(), { parse_mode: "HTML" });
    } catch (err) {
      console.error("[TOOLS ENABLE]", err.message);
      return ctx.reply(B("Unable to enable this tool. Please try again."));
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
      return ctx.reply(B("Unable to disable this tool. Please try again."));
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
