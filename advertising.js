const { Markup } = require("telegraf");
const { pool } = require("./database");

const pending = new Map();
const PURCHASE_URL = "https://t.me/Hamadd_Fx?text=Hey%21%20I%20want%20to%20buy%20Premium%20Membership%20of%20your%20bot.";

function bold(text) {
  return "<b>" + String(text).replace(/[&<>"]/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  })[c]) + "</b>";
}

function keyboard(active) {
  const rows = active
    ? [
        [
          Markup.button.callback("𝗦𝗘𝗧 𝗣𝗥𝗢𝗠𝗢", "AD:SET"),
          Markup.button.callback("𝗣𝗥𝗢𝗠𝗢 𝗦𝗧𝗔𝗥𝗧", "AD:START")
        ],
        [
          Markup.button.callback("𝗣𝗥𝗢𝗠𝗢 𝗦𝗧𝗢𝗣", "AD:STOP"),
          Markup.button.callback("𝗦𝗧𝗔𝗧𝗦", "AD:STATS")
        ],
        [
          Markup.button.callback("𝗦𝗨𝗕𝗦𝗖𝗥𝗜𝗣𝗧𝗜𝗢𝗡", "AD:SUBSCRIPTION"),
          Markup.button.callback("𝗖𝗔𝗡𝗖𝗘𝗟", "AD:CANCEL")
        ]
      ]
    : [
        [
          Markup.button.url("💎 𝗣𝗨𝗥𝗖𝗛𝗔𝗦𝗘 𝗣𝗥𝗘𝗠𝗜𝗨𝗠", PURCHASE_URL)
        ],
        [
          Markup.button.callback("𝗦𝗨𝗕𝗦𝗖𝗥𝗜𝗣𝗧𝗜𝗢𝗡", "AD:SUBSCRIPTION"),
          Markup.button.callback("𝗖𝗔𝗡𝗖𝗘𝗟", "AD:CANCEL")
        ]
      ];

  return Markup.inlineKeyboard(rows);
}

async function getSubscription(userId) {
  const result = await pool.query(
    `SELECT activated_at, expires_at
     FROM gph_ad_subscriptions
     WHERE telegram_user_id = $1`,
    [userId]
  );

  return result.rows[0] || null;
}

async function isPremium(userId) {
  const subscription = await getSubscription(userId);
  return Boolean(
    subscription &&
    new Date(subscription.expires_at).getTime() > Date.now()
  );
}

async function adsAreEnabled(userId) {
  const result = await pool.query(
    "SELECT ads_enabled FROM gph_users WHERE telegram_user_id = $1",
    [userId]
  );
  return result.rows[0]?.ads_enabled !== false;
}

function blockedKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("𝗦𝗨𝗕𝗦𝗖𝗥𝗜𝗣𝗧𝗜𝗢𝗡", "AD:SUBSCRIPTION"),
      Markup.button.callback("𝗖𝗔𝗡𝗖𝗘𝗟", "AD:CANCEL")
    ]
  ]);
}

async function getCampaign(userId) {
  const result = await pool.query(
    `SELECT * FROM gph_ad_campaigns
     WHERE advertiser_user_id = $1
     ORDER BY id DESC LIMIT 1`,
    [userId]
  );

  return result.rows[0] || null;
}

function dateText(value) {
  if (!value) return "NOT ACTIVATED";

  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short"
  });
}

function remainingText(expiresAt) {
  const remaining = new Date(expiresAt).getTime() - Date.now();

  if (remaining <= 0) return "0 DAYS";

  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);

  return `${days} DAYS, ${hours} HOURS, ${minutes} MINUTES`;
}

async function subscriptionMessage(userId) {
  const subscription = await getSubscription(userId);

  if (!subscription) {
    return (
      "<b>𝗣𝗥𝗘𝗠𝗜𝗨𝗠 𝗦𝗨𝗕𝗦𝗖𝗥𝗜𝗣𝗧𝗜𝗢𝗡</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n\n" +
      "<b>Activated On:</b> NOT ACTIVATED\n" +
      "<b>Expires On:</b> NOT AVAILABLE\n" +
      "<b>Remaining Time:</b> 0 DAYS\n" +
      "<b>Status:</b> INACTIVE"
    );
  }

  const active = new Date(subscription.expires_at).getTime() > Date.now();

  return (
    "<b>𝗣𝗥𝗘𝗠𝗜𝗨𝗠 𝗦𝗨𝗕𝗦𝗖𝗥𝗜𝗣𝗧𝗜𝗢𝗡</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "<b>Activated On:</b> " + bold(dateText(subscription.activated_at)) + "\n" +
    "<b>Expires On:</b> " + bold(dateText(subscription.expires_at)) + "\n" +
    "<b>Remaining Time:</b> " + bold(remainingText(subscription.expires_at)) + "\n" +
    "<b>Status:</b> " + bold(active ? "ACTIVE" : "EXPIRED")
  );
}

async function showMenu(ctx, edit = false) {
  const userId = String(ctx.from.id);
  const active = await isPremium(userId);
  const adsEnabled = await adsAreEnabled(userId);

  const message = !adsEnabled
    ? "<b>🚫 ADVERTISING ACCESS DISABLED</b>\\n\\n" +
      "<b>Your advertising access has been disabled by the administrator.</b>"
    : active
    ? "<b>𝗚𝗢𝗟𝗗 𝗣𝗜𝗣𝗦 𝗛𝗨𝗡𝗧𝗘𝗥 — 𝗔𝗗𝗩𝗘𝗥𝗧𝗜𝗦𝗜𝗡𝗚</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n\n" +
      "<b>Manage your advertising campaign using the options below.</b>"
    : "<b>🔒 ACCESS DENIED</b>\n\n" +
      "<b>Purchase Premium for access.</b>\n" +
      "<b>Your Premium subscription is inactive or expired.</b>";

  const options = {
    parse_mode: "HTML",
    ...(adsEnabled ? keyboard(active) : blockedKeyboard())
  };

  if (edit) {
    return ctx.editMessageText(message, options);
  }

  return ctx.reply(message, options);
}

function registerAdvertising(bot, showHome) {
  bot.command("advertising", async ctx => {
    if (ctx.chat.type !== "private") {
      return ctx.reply("<b>Please open Advertising in a private chat.</b>", {
        parse_mode: "HTML"
      });
    }

    try {
      return await showMenu(ctx);
    } catch (err) {
      console.error("[ADVERTISING MENU]", err.message);
      return ctx.reply("<b>Something went wrong. Please try again later.</b>", {
        parse_mode: "HTML"
      });
    }
  });

  bot.action(/^AD:(.+)$/, async ctx => {
    await ctx.answerCbQuery();

    if (ctx.chat.type !== "private") {
      return ctx.reply("<b>Please use this menu in a private chat.</b>", {
        parse_mode: "HTML"
      });
    }

    const userId = String(ctx.from.id);
    const action = ctx.match[1];

    try {
      if (action === "CANCEL") {
        pending.delete(userId);
        return showHome(ctx, true);
      }

      if (action === "MENU") {
        return showMenu(ctx, true);
      }

      if (action === "SUBSCRIPTION") {
        return ctx.reply(await subscriptionMessage(userId), {
          parse_mode: "HTML",
          ...keyboard(await isPremium(userId))
        });
      }

      if (
        ["SET", "START", "STOP", "STATS"].includes(action) &&
        !(await adsAreEnabled(userId))
      ) {
        pending.delete(userId);
        return ctx.reply(
          "<b>🚫 ADVERTISING ACCESS DISABLED</b>\\n\\n" +
          "<b>Your advertising access has been disabled by the administrator.</b>",
          { parse_mode: "HTML", ...blockedKeyboard() }
        );
      }

      if (!(await isPremium(userId))) {
        pending.delete(userId);
        return ctx.reply(
          "<b>🔒 ACCESS DENIED</b>\n\n<b>Purchase Premium for access.</b>",
          {
            parse_mode: "HTML",
            ...keyboard(false)
          }
        );
      }

      if (action === "SET") {
        pending.set(userId, "ad_text");

        return ctx.reply(
          "<b>𝗦𝗘𝗧 𝗣𝗥𝗢𝗠𝗢</b>\n\n" +
          "<b>Send your advertising text in your next message.</b>\n" +
          "<b>Maximum length: 3000 characters.</b>\n" +
          "<b>Send /cancel to cancel text entry.</b>",
          { parse_mode: "HTML" }
        );
      }

      if (action === "START") {
        const campaign = await getCampaign(userId);

        if (!campaign) {
          return ctx.reply("<b>Create your promo first using SET PROMO.</b>", {
            parse_mode: "HTML",
            ...keyboard(true)
          });
        }

        if (campaign.status === "rejected") {
          return ctx.reply("<b>This campaign has been rejected and cannot be started.</b>", {
            parse_mode: "HTML",
            ...keyboard(true)
          });
        }

        if (campaign.status === "active") {
          return ctx.reply("<b>Your promo is already running.</b>", {
            parse_mode: "HTML",
            ...keyboard(true)
          });
        }

        await pool.query(
          `UPDATE gph_ad_campaigns
           SET status = 'active', updated_at = NOW()
           WHERE id = $1`,
          [campaign.id]
        );

        return ctx.reply("<b>Your promo has been started successfully.</b>", {
          parse_mode: "HTML",
          ...keyboard(true)
        });
      }

      if (action === "STOP") {
        const campaign = await getCampaign(userId);

        if (!campaign || campaign.status !== "active") {
          return ctx.reply("<b>You do not have an active promo.</b>", {
            parse_mode: "HTML",
            ...keyboard(true)
          });
        }

        await pool.query(
          `UPDATE gph_ad_campaigns
           SET status = 'paused', updated_at = NOW()
           WHERE id = $1`,
          [campaign.id]
        );

        return ctx.reply("<b>Your promo has been stopped.</b>", {
          parse_mode: "HTML",
          ...keyboard(true)
        });
      }

      if (action === "STATS") {
        const campaign = await getCampaign(userId);

        if (!campaign) {
          return ctx.reply("<b>No advertising campaign found. Use SET PROMO first.</b>", {
            parse_mode: "HTML",
            ...keyboard(true)
          });
        }

        const result = await pool.query(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
             COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
           FROM gph_ad_deliveries
           WHERE campaign_id = $1`,
          [campaign.id]
        );

        const stats = result.rows[0];

        return ctx.reply(
          "<b>𝗔𝗗𝗩𝗘𝗥𝗧𝗜𝗦𝗜𝗡𝗚 𝗦𝗧𝗔𝗧𝗜𝗦𝗧𝗜𝗖𝗦</b>\n" +
          "━━━━━━━━━━━━━━━━━━━━\n\n" +
          "<b>Campaign ID:</b> " + campaign.id + "\n" +
          "<b>Campaign Status:</b> " + bold(campaign.status.toUpperCase()) + "\n" +
          "<b>Total Deliveries:</b> " + stats.total + "\n" +
          "<b>Successful:</b> " + stats.sent + "\n" +
          "<b>Failed:</b> " + stats.failed,
          { parse_mode: "HTML", ...keyboard(true) }
        );
      }
    } catch (err) {
      console.error("[ADVERTISING]", err.message);
      return ctx.reply("<b>Something went wrong. Please try again later.</b>", {
        parse_mode: "HTML"
      });
    }
  });

  bot.command("cancel", ctx => {
    if (pending.delete(String(ctx.from.id))) {
      return ctx.reply("<b>Advertising text entry cancelled.</b>", {
        parse_mode: "HTML"
      });
    }
  });

  bot.on("text", async (ctx, next) => {
    const userId = String(ctx.from.id);

    if (ctx.chat.type !== "private" || pending.get(userId) !== "ad_text") {
      return next();
    }

    if (!(await adsAreEnabled(userId))) {
      pending.delete(userId);
      return ctx.reply(
        "<b>Advertising access has been disabled by the administrator.</b>",
        { parse_mode: "HTML", ...blockedKeyboard() }
      );
    }

    if (!(await isPremium(userId))) {
      pending.delete(userId);
      return ctx.reply("<b>Your Premium subscription has expired. Text entry cancelled.</b>", {
        parse_mode: "HTML"
      });
    }

    const text = ctx.message.text.trim();

    if (text.startsWith("/")) return next();

    if (!text || text.length > 3000) {
      return ctx.reply("<b>Text must contain 1–3000 characters. Try again.</b>", {
        parse_mode: "HTML"
      });
    }

    try {
      await pool.query(
        `INSERT INTO gph_advertisers
          (telegram_user_id, username, display_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (telegram_user_id)
         DO UPDATE SET username = EXCLUDED.username,
                       display_name = EXCLUDED.display_name`,
        [
          userId,
          ctx.from.username || null,
          ctx.from.first_name || "Advertiser"
        ]
      );

      const existing = await getCampaign(userId);

      if (existing) {
        await pool.query(
          `UPDATE gph_ad_campaigns
           SET ad_text = $1, status = 'draft', updated_at = NOW()
           WHERE id = $2`,
          [text, existing.id]
        );
      } else {
        await pool.query(
          `INSERT INTO gph_ad_campaigns
            (advertiser_user_id, ad_text, status)
           VALUES ($1, $2, 'draft')`,
          [userId, text]
        );
      }

      pending.delete(userId);

      return ctx.reply(
        "<b>𝗣𝗥𝗢𝗠𝗢 𝗦𝗔𝗩𝗘𝗗</b>\n\n" +
        "<b>Your promotional text has been saved as a draft.</b>\n" +
        "<b>Use PROMO START when you are ready.</b>",
        { parse_mode: "HTML", ...keyboard(true) }
      );
    } catch (err) {
      console.error("[ADVERTISING SAVE]", err.message);
      return ctx.reply("<b>Could not save your text. Please try again.</b>", {
        parse_mode: "HTML"
      });
    }
  });
}

module.exports = registerAdvertising;
