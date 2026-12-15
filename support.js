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
    [
      Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")
    ]
  ]);
}

function confirmKeyboard() {
  return Markup.inlineKeyboard([[
    Markup.button.callback("✅ 𝗖𝗢𝗡𝗙𝗜𝗥𝗠", "SUPPORT:CONFIRM"),
    Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "SUPPORT:CANCEL")
  ]]);
}

async function showSupport(ctx) {
  return ctx.reply(
    B("💬 GPH SUPPORT CENTER") + "\n\n" +
    B("Select the category that best describes your problem."),
    { parse_mode: "HTML", ...supportKeyboard() }
  );
}

function registerSupport(bot, ADMIN_ID) {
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

    pending.set(String(ctx.from.id), {
      stage: "description",
      category
    });

    return ctx.reply(
      B(category) + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Please describe your problem below.") + "\n" +
      B("Do not include passwords or private payment details."),
      { parse_mode: "HTML" }
    );
  });

  bot.action("SUPPORT:CONFIRM", async ctx => {
    await ctx.answerCbQuery();

    const userId = String(ctx.from.id);
    const ticket = pending.get(userId);

    if (!ticket || ticket.stage !== "confirm") {
      return ctx.answerCbQuery("Already submitted or expired.");
    }

    // Prevent duplicate submissions from repeated button taps.
    ticket.stage = "submitting";

    const client = await pool.connect();
    let requestId;

    try {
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

      requestId = created.rows[0].id;

      await client.query(`
        INSERT INTO gph_support_messages
          (request_id, sender_role, sender_user_id, message)
        VALUES ($1, 'user', $2, $3)
      `, [requestId, userId, ticket.description]);

      await client.query("COMMIT");
      pending.delete(userId);
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      ticket.stage = "confirm";
      console.error("[SUPPORT SAVE]", err.message);
      return ctx.editMessageText(
        B("⚠️ COULD NOT SUBMIT YOUR REQUEST") + "\n\n" +
        B("Please try confirming again shortly."),
        { parse_mode: "HTML", ...confirmKeyboard() }
      );
    } finally {
      client.release();
    }

    return ctx.editMessageText(
      B("✅ YOUR REQUEST HAS BEEN SUBMITTED") + "\n\n" +
      B("Ticket ID: #") + B(requestId) + "\n" +
      B("Our support team will contact you through this bot.") + "\n" +
      B("Please note: replies to support messages are disabled."),
      { parse_mode: "HTML" }
    );
  });

  bot.action("SUPPORT:CANCEL", async ctx => {
    await ctx.answerCbQuery();
    pending.delete(String(ctx.from.id));
    return showSupport(ctx);
  });

  bot.command("cancel", async (ctx, next) => {
    if (pending.has(String(ctx.from.id))) {
      pending.delete(String(ctx.from.id));
      return ctx.reply(B("Support request cancelled."));
    }
    return next();
  });

  bot.on("text", async (ctx, next) => {
    if (ctx.chat.type !== "private") return next();

    const userId = String(ctx.from.id);
    const ticket = pending.get(userId);

    if (!ticket || ticket.stage !== "description") return next();

    const description = ctx.message.text.trim();

    if (description.startsWith("/")) return next();

    if (!description || description.length > 2000) {
      return ctx.reply(B("Please enter a description between 1 and 2000 characters."));
    }

    ticket.description = description;
    ticket.stage = "confirm";
    pending.set(userId, ticket);

    return ctx.reply(
      B("📋 CONFIRM YOUR SUPPORT REQUEST") + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Category: ") + B(ticket.category) + "\n\n" +
      B("Problem:") + "\n" +
      B(ticket.description) + "\n\n" +
      B("Confirm to submit your request. You cannot reply to the admin's response."),
      { parse_mode: "HTML", ...confirmKeyboard() }
    );
  });
}

module.exports = registerSupport;
