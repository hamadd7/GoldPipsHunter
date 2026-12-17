const { Telegraf, Markup } = require("telegraf");
const fs = require("fs");
const http = require("http");
const { initDatabase } = require("./database");

const token = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "");
if (!token || !ADMIN_ID) {
  console.error("Missing BOT_TOKEN or ADMIN_ID");
  process.exit(1);
}

const bot = new Telegraf(token);

bot.use(async (ctx, next) => {
  const wrap = value => {
    const parts = String(value).split(/(<[^>]+>)/g);
    let insideCode = 0;

    return parts.map(part => {
      if (part.startsWith("<") && part.endsWith(">")) {
        if (/^<(code|pre)(?:\s|>)/i.test(part)) insideCode++;
        if (/^<\/(code|pre)\s*>/i.test(part)) insideCode = Math.max(0, insideCode - 1);
        return part;
      }

      if (!part || insideCode) return part;
      return "<b>" + part + "</b>";
    }).join("");
  };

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
const registerAdmin = require("./admin-panel");
const registerSupport = require("./support");
const registerTools = require("./tools");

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
  "/about.html": "about.html",
  "/privacy.html": "privacy.html",
  "/terms.html": "terms.html",
  "/ads.js": "ads.js",
  "/assets/gph-logo.webp": "assets/gph-logo.webp"
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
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


function isOwner(ctx) {
  return Boolean(ctx.from && String(ctx.from.id) === ADMIN_ID);
}


function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;"
  })[ch]);
}

function unicodeBold(value) {
  return String(value).replace(/[A-Za-z]/g, ch => {
    const code = ch.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 0x1D5D4 : 0x1D5EE;
    return String.fromCodePoint(base + code - (code >= 65 && code <= 90 ? 65 : 97));
  });
}

function mainKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("✨ 𝗔𝗕𝗢𝗨𝗧", "PAGE:ABOUT"),
      Markup.button.callback("📚 𝗛𝗘𝗟𝗣", "PAGE:HELP")
    ],
    [
      Markup.button.url("📡 𝗢𝗙𝗙𝗜𝗖𝗜𝗔𝗟 𝗖𝗛𝗔𝗡𝗡𝗘𝗟", CHANNEL)
    ]
  ]);
}

const pages = {
  ABOUT: {
    title: "👑 𝗔𝗕𝗢𝗨𝗧 𝗚𝗢𝗟𝗗 𝗣𝗜𝗣𝗦 𝗛𝗨𝗡𝗧𝗘𝗥",
    body:
      "Welcome to <b>Gold Pips Hunter</b>!\n\n" +
      "✨ Your hub for gold-market updates and educational content.\n\n" +
      "📊 Market information\n" +
      "📚 Trading education\n" +
      "📡 Official channel updates\n\n" +
      "⚠️ Information is educational only. Trading involves risk and no profit is guaranteed."
  },
  HELP: {
    title: "📚 𝗚𝗣𝗛 𝗛𝗘𝗟𝗣 𝗖𝗘𝗡𝗧𝗘𝗥",
    body:
      "Welcome to the help center!\n\n" +
      "🏠 /start — Main menu\n" +
      "📚 /help — Help center\n" +
      "👑 /about — About GPH\n" +
      "🆔 /id — Your Telegram ID\n" +
      "💬 /support — Contact support\n" +
      "📊 /market — Live market checker\n\n" +
      "Select a button below for assistance."
  },
  PRIVACY: {
    title: "🛡️ 𝗣𝗥𝗜𝗩𝗔𝗖𝗬 𝗖𝗘𝗡𝗧𝗘𝗥",
    body: "Your privacy matters. Open our official privacy policy using the button below."
  },
  TERMS: {
    title: "📜 𝗧𝗘𝗥𝗠𝗦 𝗢𝗙 𝗨𝗦𝗘",
    body: "Please review the official terms before using Gold Pips Hunter."
  }
};

async function showHome(ctx, edit = false) {
  const name = escapeHtml(ctx.from?.first_name || "Trader");

  const message =
    "✦ <b>𝗚𝗢𝗟𝗗 𝗣𝗜𝗣𝗦 𝗛𝗨𝗡𝗧𝗘𝗥</b> ✦\n" +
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

registerAdmin(bot, ADMIN_ID);
registerSupport(bot, ADMIN_ID, showHome);
registerTools(bot);

bot.start(ctx => showHome(ctx));
bot.command("hello", ctx => showHome(ctx));
bot.command("about", ctx => showPageAsMessage(ctx, "ABOUT"));
bot.command("help", ctx => showPageAsMessage(ctx, "HELP"));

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


const MARKET_API = "https://biquote.io/api/latest";

const MARKET_PAIRS = [
  ["XAUUSD", "Gold", "🥇"],
  ["XAGUSD", "Silver", "🥈"],
  ["BTCUSD", "Bitcoin", "₿"],
  ["AUDNZD", "AUD / NZD", "🇦🇺🇳🇿"],
  ["EURUSD", "EUR / USD", "🇪🇺"],
  ["GBPUSD", "GBP / USD", "🇬🇧"],
  ["USDJPY", "USD / JPY", "🇯🇵"],
  ["AUDUSD", "AUD / USD", "🇦🇺"],
  ["USDCAD", "USD / CAD", "🇨🇦"],
  ["USDCHF", "USD / CHF", "🇨🇭"],
  ["NZDUSD", "NZD / USD", "🇳🇿"]
];

const MARKET_MAP = new Map(
  MARKET_PAIRS.map(pair => [pair[0], pair])
);

function marketPairKeyboard() {
  const rows = [];

  for (let i = 0; i < MARKET_PAIRS.length; i += 2) {
    const row = MARKET_PAIRS.slice(i, i + 2).map(pair =>
      Markup.button.callback(
        pair[2] + "  " + unicodeBold(pair[0]),
        "MARKET:PAIR:" + pair[0]
      )
    );
    rows.push(row);
  }

  return Markup.inlineKeyboard(rows);
}

function marketResultKeyboard(symbol) {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("🔄 𝗥𝗘𝗙𝗥𝗘𝗦𝗛", "MARKET:REFRESH:" + symbol),
      Markup.button.callback("🔁 𝗖𝗛𝗔𝗡𝗚𝗘 𝗣𝗔𝗜𝗥", "MARKET:CHANGE")
    ]
  ]);
}

async function showMarketSelector(ctx, edit = false) {
  const message =
    "<b>📊 𝗚𝗣𝗛 𝗟𝗜𝗩𝗘 𝗠𝗔𝗥𝗞𝗘𝗧 𝗖𝗛𝗘𝗖𝗞𝗘𝗥</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "<b>Select an instrument to view its latest market data.</b>\n\n" +
    "<b>Available instruments: 11</b>\n" +
    "<i>Market information only. No trading signals or recommendations.</i>";

  if (edit) {
    return ctx.editMessageText(message, {
      parse_mode: "HTML",
      ...marketPairKeyboard()
    });
  }

  return ctx.reply(message, {
    parse_mode: "HTML",
    ...marketPairKeyboard()
  });
}

function marketPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "Unavailable";

  const decimals =
    number >= 1000 ? 2 :
    number >= 100 ? 3 :
    number >= 1 ? 5 : 6;

  return number.toFixed(decimals);
}

function marketTimestamp(value) {
  if (!value) return "Unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";

  return date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

async function fetchMarketQuote(symbol) {
  const url = new URL(MARKET_API);
  url.searchParams.append("symbols", symbol);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" }
  });

  if (!response.ok) {
    throw new Error("Market API returned HTTP " + response.status);
  }

  const data = await response.json();
  const quote = data && data[symbol];

  if (!quote || typeof quote !== "object") {
    throw new Error("No quote available for " + symbol);
  }

  let mid = Number(quote.mid);
  if (!Number.isFinite(mid) || mid <= 0) {
    const bid = Number(quote.bid);
    const ask = Number(quote.ask);

    if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0) {
      mid = (bid + ask) / 2;
    }
  }

  if (!Number.isFinite(mid) || mid <= 0) {
    throw new Error("Invalid price received for " + symbol);
  }

  return { ...quote, mid };
}

async function showMarketQuote(ctx, symbol, edit = false) {
  const pair = MARKET_MAP.get(symbol);
  if (!pair) return;

  try {
    const quote = await fetchMarketQuote(symbol);
    const change = Number(quote.dayDiffPercent);

    const changeText = Number.isFinite(change)
      ? (change > 0 ? "+" : "") + change.toFixed(2) + "%"
      : "Unavailable";

    const state = String(quote.marketState || "").toLowerCase();
    const marketStatus =
      state === "open" ? "OPEN" :
      state === "closed" ? "CLOSED" :
      state === "pre-market" ? "PRE-MARKET" :
      state === "post-market" ? "POST-MARKET" :
      "Unavailable";

    const timestamp = marketTimestamp(quote.timestamp || quote.lastQuoteAt);
    const stale = quote.stale === true;

    const message =
      "<b>" + pair[2] + " " + unicodeBold(pair[0]) + "</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n\n" +
      "<b>💰 CURRENT PRICE</b>\n" +
      "<b>" + marketPrice(quote.mid) + "</b>\n\n" +
      "<b>📈 24H CHANGE</b>\n" +
      "<b>" + changeText + "</b>\n\n" +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      "<b>🌐 MARKET STATUS:</b> " + marketStatus + "\n" +
      "<b>📡 DATA STATUS:</b> " + (stale ? "DELAYED" : "LIVE") + "\n" +
      "<b>🕒 UPDATED:</b> " + timestamp + "\n" +
      "━━━━━━━━━━━━━━━━━━━━\n\n" +
      "<b>ℹ️ Market information only</b>";

    if (edit) {
      return ctx.editMessageText(message, {
        parse_mode: "HTML",
        ...marketResultKeyboard(symbol)
      });
    }

    return ctx.reply(message, {
      parse_mode: "HTML",
      ...marketResultKeyboard(symbol)
    });
  } catch (err) {
    console.error("[MARKET CHECKER]", symbol, err.message);

    const message =
      "<b>⚠️ MARKET DATA UNAVAILABLE</b>\n\n" +
      "<b>Instrument:</b> " + unicodeBold(symbol) + "\n" +
      "<b>Reason:</b> Could not retrieve the latest quote.\n\n" +
      "<i>Please try again shortly.</i>";

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.callback("🔄 𝗥𝗘𝗙𝗥𝗘𝗦𝗛", "MARKET:REFRESH:" + symbol),
        Markup.button.callback("🔁 𝗖𝗛𝗔𝗡𝗚𝗘 𝗣𝗔𝗜𝗥", "MARKET:CHANGE")
      ]
    ]);

    if (edit) {
      return ctx.editMessageText(message, {
        parse_mode: "HTML",
        ...keyboard
      });
    }

    return ctx.reply(message, {
      parse_mode: "HTML",
      ...keyboard
    });
  }
}

bot.command("market", ctx => showMarketSelector(ctx));
bot.command("markets", ctx => showMarketSelector(ctx));

bot.action(/^MARKET:PAIR:([A-Z0-9]+)$/, async ctx => {
  await ctx.answerCbQuery();
  return showMarketQuote(ctx, ctx.match[1], true);
});

bot.action(/^MARKET:REFRESH:([A-Z0-9]+)$/, async ctx => {
  await ctx.answerCbQuery("𝗨𝗽𝗱𝗮𝘁𝗶𝗻𝗴 𝗺𝗮𝗿𝗸𝗲𝘁 𝗱𝗮𝘁𝗮...");
  return showMarketQuote(ctx, ctx.match[1], true);
});

bot.action("MARKET:CHANGE", async ctx => {
  await ctx.answerCbQuery();
  return showMarketSelector(ctx, true);
});

bot.catch(err => console.error("Bot error:", err));

initDatabase().then(() => bot.launch({
  allowedUpdates: []
})).then(async () => {
  console.log("Gold Pips Hunter online.");

  const publicCommands = [
    { command: "start", description: unicodeBold("Open Gph Main Menu") },
    { command: "help", description: unicodeBold("Open Help Center") },
    { command: "about", description: unicodeBold("About Gold Pips Hunter") },
    { command: "support", description: unicodeBold("Contact Support") },
    { command: "markets", description: unicodeBold("Live Market Checker") },
    { command: "tools", description: unicodeBold("Explore Telegram Tools") }
  ];

  const adminCommands = [
    { command: "admin", description: unicodeBold("Open Owner Admin Panel") }
  ];

  await bot.telegram.setMyCommands([], {
    scope: { type: "default" }
  });

  await bot.telegram.setMyCommands(publicCommands, {
    scope: { type: "all_private_chats" }
  });

  await bot.telegram.setMyCommands(
    [...publicCommands, ...adminCommands],
    { scope: { type: "chat", chat_id: Number(ADMIN_ID) } }
  );

  await bot.telegram.setMyCommands(publicCommands, {
    scope: { type: "all_group_chats" }
  });

  console.log("Public and admin commands submitted.");

  try {
    const ownerScope = {
      type: "chat",
      chat_id: Number(ADMIN_ID)
    };

    const ownerResult = await bot.telegram.getMyCommands({
      scope: ownerScope
    });

    const privateResult = await bot.telegram.getMyCommands({
      scope: { type: "all_private_chats" }
    });

    const ownerNames = ownerResult.map(command => "/" + command.command);
    const privateNames = privateResult.map(command => "/" + command.command);

    console.log("[COMMAND VERIFY] Owner:", ownerNames.join(", "));
    console.log("[COMMAND VERIFY] Public:", privateNames.join(", "));

    const expectedOwner = [
      "/start", "/help", "/about", "/support",
      "/markets", "/tools", "/admin"
    ];

    const missing = expectedOwner.filter(command =>
      !ownerNames.includes(command)
    );

    if (missing.length) {
      console.error("[COMMAND VERIFY] Missing owner commands:", missing.join(", "));
    } else {
      console.log("[COMMAND VERIFY] SUCCESS: Owner has all 6 commands.");
    }
  } catch (err) {
    console.error("[COMMAND VERIFY] Telegram verification failed:", err.message);
  }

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

}).catch(err => {
  console.error("Bot launch error:", err);
  process.exit(1);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
