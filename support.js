const { Markup } = require("telegraf");
const { pool } = require("./database");

const pending = new Map();

const categories = {
  market_data: "📊 MARKET DATA ISSUE",
  wrong_price: "⚠️ WRONG PRICE REPORT",
  bot: "🛠️ BOT ISSUE",
  feature: "💡 FEATURE REQUEST",
  account: "👤 ACCOUNT SUPPORT",
  other: "📝 OTHER"
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  })[c]);
}

function B(value) {
  return "<b>" + escapeHtml(value) + "</b>";
}

function supportKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("📊 𝗠𝗔𝗥𝗞𝗘𝗧 𝗗𝗔𝗧𝗔 𝗜𝗦𝗦𝗨𝗘", "SUPPORT:CATEGORY:market_data"),
      Markup.button.callback("⚠️ 𝗪𝗥𝗢𝗡𝗚 𝗣𝗥𝗜𝗖𝗘 𝗥𝗘𝗣𝗢𝗥𝗧", "SUPPORT:CATEGORY:wrong_price")
    ],
    [
      Markup.button.callback("🛠️ 𝗕𝗢𝗧 𝗜𝗦𝗦𝗨𝗘", "SUPPORT:CATEGORY:bot"),
      Markup.button.callback("💡 𝗙𝗘𝗔𝗧𝗨𝗥𝗘 𝗥𝗘𝗤𝗨𝗘𝗦𝗧", "SUPPORT:CATEGORY:feature")
    ],
    [
      Markup.button.callback("👤 𝗔𝗖𝗖𝗢𝗨𝗡𝗧 𝗦𝗨𝗣𝗣𝗢𝗥𝗧", "SUPPORT:CATEGORY:account"),
      Markup.button.callback("📝 𝗢𝗧𝗛𝗘𝗥", "SUPPORT:CATEGORY:other")
    ],
    [Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")]
  ]);
}

function confirmKeyboard() {
  return Markup.inlineKeyboard([[
    Markup.button.callback("✅ 𝗖𝗢𝗡𝗙𝗜𝗥𝗠", "SUPPORT:CONFIRM"),
    Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "SUPPORT:CANCEL")
  ]]);
}

async function editSupportPrompt(ctx, ticket, message, extra = {}) {
  if (!ticket?.promptChatId || !ticket?.promptMessageId) {
    return false;
  }

  try {
    await ctx.telegram.editMessageText(
      ticket.promptChatId,
      ticket.promptMessageId,
      undefined,
      message,
      { parse_mode: "HTML", ...extra }
    );
    return true;
  } catch (err) {
    if (String(err.message).includes("message is not modified")) {
      return true;
    }
    throw err;
  }
}

async function showSupport(ctx) {
  return ctx.reply(
    B("💬 𝗚𝗣𝗛 SUPPORT CENTER") + "\n\n" +
    B("Select the category that best describes your problem."),
    { parse_mode: "HTML", ...supportKeyboard() }
  );
}

function registerSupport(bot) {
  bot.command("support", async ctx => {
    if (ctx.chat.type !== "private") {
      return ctx.reply(B("Please open Support in a private chat."));
    }

    pending.delete(String(ctx.from.id));
    return showSupport(ctx);
  });

  bot.action(/^SUPPORT:CATEGORY:(.+)$/, async ctx => {
    await ctx.answerCbQuery();
    if (ctx.chat.type !== "private") return;

    const category = categories[ctx.match[1]];
    if (!category) return;

    const message = ctx.callbackQuery.message;

    const ticket = {
      stage: "description",
      category,
      promptChatId: ctx.chat.id,
      promptMessageId: message.message_id
    };

    pending.set(String(ctx.from.id), ticket);

    return ctx.editMessageText(
      B(category) + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Please describe your problem below.") + "\n" +
      B("Do not include passwords or private payment details.") + "\n\n" +
      B("Send your description as a normal message."),
      {
        parse_mode: "HTML",
        ...Markup.inlineKeyboard([[
          Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "SUPPORT:CANCEL")
        ]])
      }
    );
  });

  bot.action("SUPPORT:CONFIRM", async ctx => {
    await ctx.answerCbQuery();

    const userId = String(ctx.from.id);
    const ticket = pending.get(userId);

    if (!ticket || ticket.stage !== "confirm") {
      return ctx.answerCbQuery("Already submitted or expired.");
    }

    ticket.stage = "submitting";

    let client;

    try {
      client = await pool.connect();
      await client.query("BEGIN");

      const created = await client.query(`
        INSERT INTO gph_support_requests
          (telegram_user_id, username, display_name, category)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      `, [
        userId,
        ctx.from.username || null,
        ctx.from.first_name || "User",
        ticket.category
      ]);

      const requestId = created.rows[0].id;

      await client.query(`
        INSERT INTO gph_support_messages
          (request_id, sender_role, sender_user_id, message)
        VALUES ($1, 'user', $2, $3)
      `, [requestId, userId, ticket.description]);

      await client.query("COMMIT");
      pending.delete(userId);

      return ctx.editMessageText(
        B("✅ YOUR REQUEST HAS BEEN SUBMITTED") + "\n\n" +
        B("Ticket ID: #") + B(requestId) + "\n" +
        B("Our support team will contact you through this bot.") + "\n" +
        B("Replies to support messages are disabled."),
        { parse_mode: "HTML" }
      );
    } catch (err) {
      if (client) {
        await client.query("ROLLBACK").catch(() => {});
      }

      ticket.stage = "confirm";
      pending.set(userId, ticket);

      console.error("[SUPPORT SAVE]", err.message);

      return ctx.editMessageText(
        B("⚠️ COULD NOT SUBMIT YOUR REQUEST") + "\n\n" +
        B("Please try confirming again shortly."),
        { parse_mode: "HTML", ...confirmKeyboard() }
      );
    } finally {
      if (client) client.release();
    }
  });

  bot.action("SUPPORT:CANCEL", async ctx => {
    await ctx.answerCbQuery();

    pending.delete(String(ctx.from.id));

    return ctx.editMessageText(
      B("💬 𝗚𝗣𝗛 SUPPORT CENTER") + "\n\n" +
      B("Your support request was cancelled.") + "\n\n" +
      B("Select a category if you want to start again."),
      { parse_mode: "HTML", ...supportKeyboard() }
    );
  });

  bot.command("cancel", async (ctx, next) => {
    const userId = String(ctx.from.id);
    const ticket = pending.get(userId);

    if (!ticket) return next();

    pending.delete(userId);

    if (ticket.promptMessageId) {
      return editSupportPrompt(
        ctx,
        ticket,
        B("❌ SUPPORT REQUEST CANCELLED") + "\n\n" +
        B("You can start again using /support."),
        { parse_mode: "HTML" }
      );
    }

    return ctx.reply(B("Support request cancelled."));
  });

  bot.on("text", async (ctx, next) => {
    if (ctx.chat.type !== "private") return next();

    const userId = String(ctx.from.id);
    const ticket = pending.get(userId);

    if (!ticket || ticket.stage !== "description") return next();

    const description = ctx.message.text.trim();

    if (description.startsWith("/")) return next();

    if (!description || description.length > 2000) {
      return editSupportPrompt(
        ctx,
        ticket,
        B("⚠️ INVALID DESCRIPTION") + "\n\n" +
        B("Please enter a description between 1 and 2000 characters."),
        {
          parse_mode: "HTML",
          ...Markup.inlineKeyboard([[
            Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "SUPPORT:CANCEL")
          ]])
        }
      );
    }

    ticket.description = description;
    ticket.stage = "confirm";
    pending.set(userId, ticket);

    return editSupportPrompt(
      ctx,
      ticket,
      B("📋 CONFIRM YOUR SUPPORT REQUEST") + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Category: ") + B(ticket.category) + "\n\n" +
      B("Problem:") + "\n" +
      B(ticket.description) + "\n\n" +
      B("Confirm to submit your request. Replies to the admin's response are disabled."),
      { parse_mode: "HTML", ...confirmKeyboard() }
    );
  });
}

module.exports = registerSupport;
