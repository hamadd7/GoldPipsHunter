const { Markup } = require("telegraf");

const pending = new Map();

const categories = {
  premium: "💎 PREMIUM MEMBERSHIP",
  advertising: "📢 ADVERTISING",
  bot: "🤖 BOT NOT WORKING",
  payment: "💳 PAYMENT ISSUE",
  account: "👤 ACCOUNT ISSUE",
  other: "❓ OTHER PROBLEM"
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;"
  })[c]);
}

function B(value) {
  return "<b>" + escapeHtml(value) + "</b>";
}

function supportKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("💎 𝗣𝗥𝗘𝗠𝗜𝗨𝗠", "SUPPORT:CATEGORY:premium"),
      Markup.button.callback("📢 𝗔𝗗𝗩𝗘𝗥𝗧𝗜𝗦𝗜𝗡𝗚", "SUPPORT:CATEGORY:advertising")
    ],
    [
      Markup.button.callback("🤖 𝗕𝗢𝗧 𝗜𝗦𝗦𝗨𝗘", "SUPPORT:CATEGORY:bot"),
      Markup.button.callback("💳 𝗣𝗔𝗬𝗠𝗘𝗡𝗧", "SUPPORT:CATEGORY:payment")
    ],
    [
      Markup.button.callback("👤 𝗔𝗖𝗖𝗢𝗨𝗡𝗧", "SUPPORT:CATEGORY:account"),
      Markup.button.callback("❓ 𝗢𝗧𝗛𝗘𝗥", "SUPPORT:CATEGORY:other")
    ],
    [
      Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")
    ]
  ]);
}

function confirmKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("✅ 𝗖𝗢𝗡𝗙𝗜𝗥𝗠", "SUPPORT:CONFIRM"),
      Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "SUPPORT:CANCEL")
    ]
  ]);
}

async function showSupport(ctx) {
  return ctx.reply(
    B("💬 GPH SUPPORT CENTER") + "\n\n" +
    B("Select the category that best describes your problem."),
    {
      parse_mode: "HTML",
      ...supportKeyboard()
    }
  );
}

function registerSupport(bot, ADMIN_ID, showHome) {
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

    const key = ctx.match[1];
    const category = categories[key];
    if (!category) return;

    const userId = String(ctx.from.id);
    pending.set(userId, {
      stage: "description",
      category,
      username: ctx.from.username || "Not set",
      firstName: ctx.from.first_name || "User",
      userId
    });

    return ctx.reply(
      B(category) + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Username: ") + B(ctx.from.username ? "@" + ctx.from.username : "Not set") + "\n\n" +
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
      return ctx.reply(B("Your support request has expired. Please open /support again."));
    }

    const ownerMessage =
      B("📩 NEW SUPPORT REQUEST") + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Username: ") + B(ticket.username === "Not set" ? "Not set" : "@" + ticket.username) + "\n" +
      B("Name: ") + B(ticket.firstName) + "\n" +
      B("User ID: ") + B(ticket.userId) + "\n" +
      B("Category: ") + B(ticket.category) + "\n\n" +
      B("Problem Description:") + "\n" +
      B(ticket.description);

    try {
      await ctx.telegram.sendMessage(ADMIN_ID, ownerMessage, {
        parse_mode: "HTML"
      });

      pending.delete(userId);

      return ctx.reply(
        B("✅ YOUR REQUEST HAS BEEN SENT") + "\n\n" +
        B("Our support team has received your request."),
        { parse_mode: "HTML" }
      );
    } catch (err) {
      console.error("[SUPPORT DELIVERY]", err.message);
      return ctx.reply(
        B("Could not send your request right now. Please try again later.")
      );
    }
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
      return ctx.reply(
        B("Please enter a description between 1 and 2000 characters.")
      );
    }

    ticket.description = description;
    ticket.stage = "confirm";
    pending.set(userId, ticket);

    return ctx.reply(
      B("📋 CONFIRM YOUR SUPPORT REQUEST") + "\n" +
      B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
      B("Category: ") + B(ticket.category) + "\n" +
      B("Username: ") + B(ticket.username === "Not set" ? "Not set" : "@" + ticket.username) + "\n\n" +
      B("Problem:") + "\n" +
      B(ticket.description) + "\n\n" +
      B("Confirm to send this request to support."),
      {
        parse_mode: "HTML",
        ...confirmKeyboard()
      }
    );
  });
}

module.exports = registerSupport;
