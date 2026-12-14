const { Telegraf, Markup } = require("telegraf");
const fs = require("fs");
const http = require("http");
const { initDatabase, pool } = require("./database");

const token = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "");
const ADMIN_KEY = process.env.ADMIN_KEY;

if (!token || !ADMIN_ID || !ADMIN_KEY) {
  console.error("Missing BOT_TOKEN, ADMIN_ID or ADMIN_KEY");
  process.exit(1);
}

const bot = new Telegraf(token);

bot.use(async (ctx, next) => {
  const wrap = value => "<b>" + String(value) + "</b>";

  if (typeof ctx.reply === "function") {
    const original = ctx.reply.bind(ctx);
    ctx.reply = (text, extra = {}) =>
      original(wrap(text), { parse_mode: "HTML", ...extra });
  }

  if (typeof ctx.replyWithHTML === "function") {
    const original = ctx.replyWithHTML.bind(ctx);
    ctx.replyWithHTML = (text, extra = {}) =>
      original(wrap(text), { parse_mode: "HTML", ...extra });
  }

  if (typeof ctx.editMessageText === "function") {
    const original = ctx.editMessageText.bind(ctx);
    ctx.editMessageText = (text, extra = {}) =>
      original(wrap(text), { parse_mode: "HTML", ...extra });
  }

  return next();
});
const registerAdvertising = require("./advertising");
const FILE = "./promo-data.json";

const CHANNEL = "https://t.me/GoldPipsHunter009";
const PRIVACY = "https://hamadd7.github.io/GoldPipsHunter/privacy.html";
const TERMS = "https://hamadd7.github.io/GoldPipsHunter/terms.html";
const SUPPORT = "https://t.me/Hamadd_Fx";

const WEB_APP_URL =
  (process.env.WEB_APP_URL || "https://goldpipshunter.ethiodeploy.app")
    .replace(/\/+$/, "") + "/miniapp.html";

const publicFiles = {
  "/miniapp.html": "miniapp.html",
  "/premium.html": "premium.html",
  "/privacy.html": "privacy.html",
  "/terms.html": "terms.html",
  "/assets/gph-logo.webp": "assets/gph-logo.webp"
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".webp": "image/webp"
};

const webServer = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    return res.end("Method Not Allowed");
  }

  let pathname;
  try {
    pathname = new URL(req.url, "http://localhost").pathname;
  } catch {
    res.writeHead(400);
    return res.end("Bad Request");
  }

  if (pathname === "/") {
    res.writeHead(302, { Location: "/miniapp.html" });
    return res.end();
  }

  if (pathname === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("ok");
  }

  const file = publicFiles[pathname];

  if (!file) {
    res.writeHead(404);
    return res.end("Not Found");
  }

  const extension = file.slice(file.lastIndexOf("."));
  res.writeHead(200, {
    "Content-Type": mimeTypes[extension] || "application/octet-stream",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });

  if (req.method === "HEAD") return res.end();

  const stream = fs.createReadStream(__dirname + "/" + file);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500);
    res.end("Server Error");
  });
  stream.pipe(res);
});

const httpPort = Number(process.env.PORT || 3000);

webServer.on("error", err => {
  console.error("HTTP server error:", err);
  process.exit(1);
});

webServer.listen(httpPort, "0.0.0.0", () => {
  console.log("Mini App HTTP server listening on port", httpPort);
});


function load() {
  try {
    return {
      chats: {},
      message: "",
      active: false,
      nextRun: 0,
      ...JSON.parse(fs.readFileSync(FILE, "utf8"))
    };
  } catch {
    return { chats: {}, message: "", active: false, nextRun: 0 };
  }
}

let data = load();
const unlocked = new Map();

function save() {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

function isOwner(ctx) {
  return Boolean(ctx.from && String(ctx.from.id) === ADMIN_ID);
}

function isUnlocked(ctx) {
  return isOwner(ctx) &&
    (unlocked.get(String(ctx.from.id)) || 0) > Date.now();
}

function privateOnly(ctx) {
  return ctx.chat && ctx.chat.type === "private";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;"
  })[ch]);
}

function mainKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("✨ 𝗔𝗕𝗢𝗨𝗧", "PAGE:ABOUT"),
      Markup.button.callback("📚 𝗛𝗘𝗟𝗣", "PAGE:HELP")
    ],
    [
      Markup.button.url(
        "💎 𝗕𝗨𝗬 𝗣𝗥𝗘𝗠𝗜𝗨𝗠",
        "https://t.me/Hamadd_Fx?text=Hey%21%20I%20want%20to%20buy%20Premium%20Membership%20of%20your%20bot."
      )
    ],
    [
      Markup.button.url("📡 𝗢𝗙𝗙𝗜𝗖𝗜𝗔𝗟 𝗖𝗛𝗔𝗡𝗡𝗘𝗟", CHANNEL)
    ],
    [
      Markup.button.url("💬 𝗖𝗢𝗡𝗧𝗔𝗖𝗧", SUPPORT)
    ]
  ]);
}

const pages = {
  ABOUT: {
    title: "👑 ABOUT GOLD PIPS HUNTER",
    body:
      "Welcome to <b>GOLD PIPS HUNTER</b>!\n\n" +
      "✨ Your hub for gold-market updates and educational content.\n\n" +
      "📊 Market information\n" +
      "📚 Trading education\n" +
      "📡 Official channel updates\n\n" +
      "⚠️ Information is educational only. Trading involves risk and no profit is guaranteed."
  },
  HELP: {
    title: "📚 GPH HELP CENTER",
    body:
      "Welcome to the help center!\n\n" +
      "🏠 /start — Main menu\n" +
      "📚 /help — Help center\n" +
      "👑 /about — About GPH\n" +
      "🆔 /id — Your Telegram ID\n" +
      "💬 /support — Contact support\n\n" +
      "Select a button below for assistance."
  },
  PRIVACY: {
    title: "🛡️ PRIVACY CENTER",
    body: "Your privacy matters. Open our official privacy policy using the button below."
  },
  TERMS: {
    title: "📜 TERMS OF USE",
    body: "Please review the official terms before using GOLD PIPS HUNTER."
  }
};

async function showHome(ctx, edit = false) {
  const name = escapeHtml(ctx.from?.first_name || "Trader");

  const message =
    "✦ <b>GOLD PIPS HUNTER</b> ✦\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "👋 <b>Welcome, " + name + "!</b>\n\n" +
    "✨ Welcome to your GPH control center.\n\n" +
    "📊 Market updates\n" +
    "📚 Educational insights\n" +
    "🌐 Official information\n\n" +
    "🟢 <b>BOT STATUS: ONLINE</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n" +
    "<i>Select an option below to explore.</i>";

  if (edit) {
    return ctx.editMessageText(message, {
      parse_mode: "HTML",
      ...mainKeyboard()
    });
  }

  return ctx.replyWithHTML(message, mainKeyboard());
}

async function showPage(ctx, key) {
  const page = pages[key];
  if (!page) return;

  await ctx.answerCbQuery();

  const rows = [];

  if (key === "PRIVACY") {
    rows.push([Markup.button.url("🔐 𝗢𝗣𝗘𝗡 𝗣𝗥𝗜𝗩𝗔𝗖𝗬 𝗣𝗢𝗟𝗜𝗖𝗬", PRIVACY)]);
  }

  if (key === "TERMS") {
    rows.push([Markup.button.url("📄 𝗥𝗘𝗔𝗗 𝗧𝗘𝗥𝗠𝗦", TERMS)]);
  }

  if (key === "HELP") {
    rows.push([Markup.button.url("💬 𝗖𝗢𝗡𝗧𝗔𝗖𝗧 𝗦𝗨𝗣𝗣𝗢𝗥𝗧", SUPPORT)]);
  }

  rows.push([Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")]);

  return ctx.editMessageText(
    "<b>" + page.title + "</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    page.body,
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard(rows)
    }
  );
}

async function showPageAsMessage(ctx, key) {
  const page = pages[key];
  if (!page) return;

  const rows = [];

  if (key === "PRIVACY") {
    rows.push([Markup.button.url("🔐 𝗢𝗣𝗘𝗡 𝗣𝗥𝗜𝗩𝗔𝗖𝗬 𝗣𝗢𝗟𝗜𝗖𝗬", PRIVACY)]);
  }

  if (key === "TERMS") {
    rows.push([Markup.button.url("📄 𝗥𝗘𝗔𝗗 𝗧𝗘𝗥𝗠𝗦", TERMS)]);
  }

  rows.push([Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")]);

  return ctx.reply(
    "<b>" + page.title + "</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    page.body,
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard(rows)
    }
  );
}

bot.start(ctx => showHome(ctx));
bot.command("hello", ctx => showHome(ctx));
bot.command("about", ctx => showPageAsMessage(ctx, "ABOUT"));
bot.command("help", ctx => showPageAsMessage(ctx, "HELP"));

bot.command("support", ctx => ctx.reply(
  "💬 <b>GPH SUPPORT</b>\n\nNeed assistance? Contact our support team.",
  {
    parse_mode: "HTML",
    ...Markup.inlineKeyboard([
      [Markup.button.url("💬 𝗖𝗢𝗡𝗧𝗔𝗖𝗧 𝗦𝗨𝗣𝗣𝗢𝗥𝗧", SUPPORT)],
      [Markup.button.callback("⬅️ 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨", "PAGE:HOME")]
    ])
  }
));

bot.action(/^PAGE:(.+)$/, async ctx => {
  const key = ctx.match[1];

  if (key === "HOME") {
    await ctx.answerCbQuery();
    return showHome(ctx, true);
  }

  return showPage(ctx, key);
});

bot.command("id", ctx => ctx.reply(
  "🆔 <b>YOUR TELEGRAM ID</b>\n\n<code>" +
  ctx.from.id +
  "</code>",
  { parse_mode: "HTML" }
));

// PRIVATE OWNER ACCESS
bot.command("unlock", async ctx => {
  if (!privateOnly(ctx) || !isOwner(ctx)) return;

  const key = ctx.message.text
    .replace(/^\/unlock(?:@\w+)?\s*/, "")
    .trim();

  if (!key || key !== ADMIN_KEY) {
    return ctx.reply("🔐 <b>Access denied.</b> Check your Master Key.", {
      parse_mode: "HTML"
    });
  }

  unlocked.set(
    String(ctx.from.id),
    Date.now() + 12 * 60 * 60 * 1000
  );

  return ctx.reply(
    "👑 <b>ADMIN ACCESS GRANTED</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "🟢 Admin session active for 12 hours.",
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("📊 𝗣𝗥𝗢𝗠𝗢𝗧𝗜𝗢𝗡 𝗦𝗧𝗔𝗧𝗦", "ADMIN:STATS")],
        [Markup.button.callback("📣 𝗔𝗗𝗠𝗜𝗡 𝗛𝗘𝗟𝗣", "ADMIN:HELP")]
      ])
    }
  );
});

bot.command("activatepremium", async ctx => {
  if (!privateOnly(ctx) || !isOwner(ctx) || !isUnlocked(ctx)) {
    return ctx.reply("<b>Unlock owner admin access first using /unlock.</b>", {
      parse_mode: "HTML"
    });
  }

  const userId = ctx.message.text
    .replace(/^\/activatepremium(?:@\w+)?\s*/, "")
    .trim();

  if (!/^\d{5,20}$/.test(userId)) {
    return ctx.reply(
      "<b>Usage:</b> <code>/activatepremium USER_ID</code>\n\n" +
      "<b>Example:</b> <code>/activatepremium 123456789</code>",
      { parse_mode: "HTML" }
    );
  }

  try {
    const result = await pool.query(
      `INSERT INTO gph_ad_subscriptions
        (telegram_user_id, activated_at, expires_at, activated_by)
       VALUES ($1, NOW(), NOW() + INTERVAL '30 days', $2)
       ON CONFLICT (telegram_user_id)
       DO UPDATE SET
         activated_at = NOW(),
         expires_at = NOW() + INTERVAL '30 days',
         activated_by = EXCLUDED.activated_by
       RETURNING activated_at, expires_at`,
      [userId, ctx.from.id]
    );

    const subscription = result.rows[0];

    return ctx.reply(
      "<b>PREMIUM ACTIVATED SUCCESSFULLY</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n\n" +
      "<b>User ID:</b> <code>" + userId + "</code>\n" +
      "<b>Activated On:</b> " +
      new Date(subscription.activated_at).toISOString().slice(0, 10) + "\n" +
      "<b>Expires On:</b> " +
      new Date(subscription.expires_at).toISOString().slice(0, 10) + "\n" +
      "<b>Duration:</b> 30 DAYS",
      { parse_mode: "HTML" }
    );
  } catch (err) {
    console.error("[PREMIUM ACTIVATION]", err.message);
    return ctx.reply("<b>Could not activate Premium. Please try again.</b>", {
      parse_mode: "HTML"
    });
  }
});

bot.action("ADMIN:HELP", async ctx => {
  await ctx.answerCbQuery();

  if (!isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first.");
  }

  return ctx.reply(
    "👑 <b>ADMIN COMMAND CENTER</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "/setpromo Your message — Set promotion\n" +
    "/promostart — Start scheduled promotions\n" +
    "/promostop — Stop promotions\n" +
    "/stats — Campaign report",
    { parse_mode: "HTML" }
  );
});

bot.action("ADMIN:STATS", async ctx => {
  await ctx.answerCbQuery();

  if (!isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first.");
  }

  return sendStats(ctx);
});

bot.command("setpromo", async ctx => {
  if (!privateOnly(ctx) || !isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first using /unlock.");
  }

  const message = ctx.message.text
    .replace(/^\/setpromo(?:@\w+)?\s*/, "")
    .trim();

  if (!message) {
    return ctx.reply("📝 Usage: /setpromo Your promotional message");
  }

  data.message = message;
  save();

  return ctx.reply("✅ <b>Promotion message saved successfully.</b>", {
    parse_mode: "HTML"
  });
});

bot.command("promostart", async ctx => {
  if (!privateOnly(ctx) || !isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first using /unlock.");
  }

  if (!data.message) {
    return ctx.reply("📝 Set a message first using /setpromo.");
  }

  if (!Object.keys(data.chats).length) {
    return ctx.reply(
      "📭 No approved destinations yet. A group or channel admin must opt in using /joinpromo."
    );
  }

  data.active = true;
  data.nextRun = 0;
  save();

  return ctx.reply(
    "🚀 <b>Scheduled promotions started!</b>\n\nNext delivery will begin shortly.",
    { parse_mode: "HTML" }
  );
});

bot.command("promostop", ctx => {
  if (!privateOnly(ctx) || !isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first.");
  }

  data.active = false;
  save();

  return ctx.reply("⏸️ <b>Scheduled promotions stopped.</b>", {
    parse_mode: "HTML"
  });
});

function sendStats(ctx) {
  return ctx.reply(
    "📊 <b>GPH CAMPAIGN REPORT</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "📍 Approved destinations: <b>" +
    Object.keys(data.chats).length +
    "</b>\n" +
    "⚙️ Status: <b>" +
    (data.active ? "RUNNING 🟢" : "STOPPED ⚪") +
    "</b>\n" +
    "📝 Message set: <b>" +
    (data.message ? "YES" : "NO") +
    "</b>",
    { parse_mode: "HTML" }
  );
}

bot.command("stats", ctx => {
  if (!privateOnly(ctx) || !isUnlocked(ctx)) {
    return ctx.reply("🔒 Unlock admin access first.");
  }

  return sendStats(ctx);
});

// GROUP OPT-IN
bot.command("joinpromo", async ctx => {
  if (!["group", "supergroup"].includes(ctx.chat.type)) {
    return ctx.reply("ℹ️ Use /joinpromo inside the group.");
  }

  try {
    const member = await ctx.telegram.getChatMember(
      ctx.chat.id,
      ctx.from.id
    );

    if (!["creator", "administrator"].includes(member.status)) {
      return ctx.reply("⛔ Only group admins can register this group.");
    }

    data.chats[String(ctx.chat.id)] = {
      title: ctx.chat.title || "Group",
      type: ctx.chat.type
    };

    save();

    return ctx.reply(
      "✅ <b>GROUP REGISTERED</b>\n\nThis group has opted in to GPH promotions. Use /leavepromo to opt out.",
      { parse_mode: "HTML" }
    );
  } catch {
    return ctx.reply("⚠️ Could not verify admin permission. Please try again.");
  }
});

bot.command("leavepromo", async ctx => {
  if (!["group", "supergroup"].includes(ctx.chat.type)) return;

  try {
    const member = await ctx.telegram.getChatMember(
      ctx.chat.id,
      ctx.from.id
    );

    if (!["creator", "administrator"].includes(member.status)) {
      return ctx.reply("⛔ Only group admins can remove this group.");
    }

    delete data.chats[String(ctx.chat.id)];
    save();

    return ctx.reply("✅ This group has been removed from GPH promotions.");
  } catch {
    return ctx.reply("⚠️ Could not verify admin permission.");
  }
});

// CHANNEL OPT-IN
bot.on("channel_post", async ctx => {
  const post = ctx.channelPost;

  if (!post.text || !/^\/joinpromo(?:@\w+)?\s*$/.test(post.text)) {
    return;
  }

  try {
    const me = await ctx.telegram.getMe();
    const member = await ctx.telegram.getChatMember(ctx.chat.id, me.id);

    if (member.status !== "administrator" || !member.can_post_messages) {
      console.log("Channel registration rejected: bot lacks posting permission.");
      return;
    }

    data.chats[String(ctx.chat.id)] = {
      title: ctx.chat.title || "Channel",
      type: "channel"
    };

    save();
    console.log("Channel opted in:", ctx.chat.id);
  } catch (err) {
    console.error("Channel registration error:", err.message);
  }
});

// SCHEDULED PROMOTIONS
let sending = false;

async function sendPromotions() {
  if (!data.active || !data.message || sending) return;

  sending = true;

  try {
    for (const id of Object.keys(data.chats)) {
      if (!data.active) break;

      try {
        await bot.telegram.sendMessage(id, "<b>" + escapeHtml(data.message) + "</b>", { parse_mode: "HTML" });
        console.log("Promotion delivered:", id);
      } catch (err) {
        console.error("Delivery failed:", id, err.message);
      }

      await new Promise(resolve => setTimeout(resolve, 1200));
    }

    if (data.active) {
      data.nextRun = Date.now() + 24 * 60 * 60 * 1000;
      save();
    }
  } finally {
    sending = false;
  }
}

setInterval(() => {
  if (data.active && Date.now() >= data.nextRun) {
    sendPromotions();
  }
}, 30000);

registerAdvertising(bot, showHome);

bot.catch(err => console.error("Bot error:", err));

initDatabase().then(() => bot.launch()).then(async () => {
  console.log("GOLD PIPS HUNTER online.");

  const publicCommands = [
    { command: "start", description: "𝗢𝗽𝗲𝗻 𝗚𝗣𝗛 𝗺𝗮𝗶𝗻 𝗺𝗲𝗻𝘂" },
    { command: "help", description: "𝗢𝗽𝗲𝗻 𝗵𝗲𝗹𝗽 𝗰𝗲𝗻𝘁𝗲𝗿" },
    { command: "about", description: "𝗔𝗯𝗼𝘂𝘁 𝗚𝗢𝗟𝗗 𝗣𝗜𝗣𝗦 𝗛𝗨𝗡𝗧𝗘𝗥" },
    { command: "support", description: "𝗖𝗼𝗻𝘁𝗮𝗰𝘁 𝘀𝘂𝗽𝗽𝗼𝗿𝘁" },
    { command: "advertising", description: "𝗢𝗽𝗲𝗻 𝗮𝗱𝘃𝗲𝗿𝘁𝗶𝘀𝗶𝗻𝗴 𝗺𝗲𝗻𝘂" }
  ];

  const adminCommands = [
    ...publicCommands,
    { command: "id", description: "𝗦𝗵𝗼𝘄 𝗧𝗲𝗹𝗲𝗴𝗿𝗮𝗺 𝗜𝗗" },
    { command: "unlock", description: "𝗨𝗻𝗹𝗼𝗰𝗸 𝗼𝘄𝗻𝗲𝗿 𝗮𝗱𝗺𝗶𝗻 𝗮𝗰𝗰𝗲𝘀𝘀" },
    { command: "setpromo", description: "𝗦𝗲𝘁 𝗽𝗿𝗼𝗺𝗼𝘁𝗶𝗼𝗻 𝗺𝗲𝘀𝘀𝗮𝗴𝗲" },
    { command: "promostart", description: "𝗦𝘁𝗮𝗿𝘁 𝘀𝗰𝗵𝗲𝗱𝘂𝗹𝗲𝗱 𝗽𝗿𝗼𝗺𝗼𝘁𝗶𝗼𝗻𝘀" },
    { command: "promostop", description: "𝗦𝘁𝗼𝗽 𝘀𝗰𝗵𝗲𝗱𝘂𝗹𝗲𝗱 𝗽𝗿𝗼𝗺𝗼𝘁𝗶𝗼𝗻𝘀" },
    { command: "stats", description: "𝗩𝗶𝗲𝘄 𝗰𝗮𝗺𝗽𝗮𝗶𝗴𝗻 𝘀𝘁𝗮𝘁𝗶𝘀𝘁𝗶𝗰𝘀" },
    { command: "activatepremium", description: "𝗔𝗰𝘁𝗶𝘃𝗮𝘁𝗲 𝟯𝟬-𝗱𝗮𝘆 𝗣𝗿𝗲𝗺𝗶𝘂𝗺" }
  ];

  await bot.telegram.setMyCommands(publicCommands, {
    scope: { type: "all_private_chats" }
  });

  await bot.telegram.setMyCommands(adminCommands, {
    scope: { type: "chat", chat_id: ADMIN_ID }
  });

  await bot.telegram.setMyCommands(publicCommands, {
    scope: { type: "all_group_chats" }
  });

  console.log("Public and admin commands configured.");

  try {
    await bot.telegram.setChatMenuButton({
      type: "web_app",
      text: "Mini App",
      web_app: { url: WEB_APP_URL }
    });
    console.log("Telegram Mini App Menu Button configured.");
  } catch (err) {
    console.error("Menu Button setup failed:", err.message);
  }

  if (data.active && Date.now() >= data.nextRun) {
    sendPromotions();
  }
}).catch(err => {
  console.error("Bot launch error:", err);
  process.exit(1);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
