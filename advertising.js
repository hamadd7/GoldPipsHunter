const { Markup } = require("telegraf");
const { pool } = require("./database");

const pending = new Map();

function bold(text) {
  return "<b>" + String(text).replace(/[&<>"]/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  })[c]) + "</b>";
}

function keyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("📝 Set Advertising Text", "AD:SET")],
    [Markup.button.callback("✏️ Edit Advertising Text", "AD:EDIT")],
    [Markup.button.callback("📊 My Advertising Status", "AD:STATUS")],
    [Markup.button.callback("📈 Advertising Statistics", "AD:STATS")],
    [Markup.button.callback("⚙️ Enable / Disable Advertising", "AD:TOGGLE")],
    [Markup.button.callback("💳 Payment & Activation Info", "AD:PAYMENT")]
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

async function showMenu(ctx, edit = false) {
  const message =
    "<b>📢 GOLD PIPS HUNTER — ADVERTISING</b>\n" +
    "━━━━━━━━━━━━━━━━━━━━\n\n" +
    "<b>Manage your advertising campaign using the options below.</b>\n\n" +
    "<b>🔒 Advertising activation requires confirmed payment.</b>";

  if (edit) {
    return ctx.editMessageText(message, {
      parse_mode: "HTML",
      ...keyboard()
    });
  }

  return ctx.reply(message, {
    parse_mode: "HTML",
    ...keyboard()
  });
}

function registerAdvertising(bot) {
  bot.command("advertising", async ctx => {
    if (ctx.chat.type !== "private") {
      return ctx.reply("<b>📩 Please open advertising in a private chat.</b>", {
        parse_mode: "HTML"
      });
    }
    return showMenu(ctx);
  });

  bot.action(/^AD:(.+)$/, async ctx => {
    await ctx.answerCbQuery();

    if (ctx.chat.type !== "private") {
      return ctx.reply("<b>📩 Please use this menu in a private chat.</b>", {
        parse_mode: "HTML"
      });
    }

    const userId = String(ctx.from.id);
    const action = ctx.match[1];

    try {
      if (action === "MENU") return showMenu(ctx, true);

      if (action === "SET" || action === "EDIT") {
        const campaign = await getCampaign(userId);

        if (action === "SET" && campaign) {
          return ctx.reply(
            "<b>⚠️ An advertising campaign already exists. Use Edit Advertising Text.</b>",
            { parse_mode: "HTML" }
          );
        }

        if (action === "EDIT" && !campaign) {
          return ctx.reply(
            "<b>📝 No campaign found. Use Set Advertising Text first.</b>",
            { parse_mode: "HTML" }
          );
        }

        pending.set(userId, "ad_text");

        return ctx.reply(
          "<b>📝 Send your advertising text in your next message.</b>\n\n" +
          "<b>Maximum length: 3000 characters.</b>\n" +
          "<b>Send /cancel to cancel.</b>",
          { parse_mode: "HTML" }
        );
      }

      if (action === "STATUS") {
        const campaign = await getCampaign(userId);

        if (!campaign) {
          return ctx.reply(
            "<b>📭 You have not created an advertising campaign yet.</b>",
            { parse_mode: "HTML", ...keyboard() }
          );
        }

        return ctx.reply(
          "<b>📊 YOUR ADVERTISING STATUS</b>\n" +
          "━━━━━━━━━━━━━━━━━━━━\n\n" +
          "<b>Campaign ID:</b> " + campaign.id + "\n" +
          "<b>Status:</b> " + bold(campaign.status.toUpperCase()) + "\n" +
          "<b>Created:</b> " +
          new Date(campaign.created_at).toISOString().slice(0, 10),
          { parse_mode: "HTML", ...keyboard() }
        );
      }

      if (action === "STATS") {
        const campaign = await getCampaign(userId);

        if (!campaign) {
          return ctx.reply("<b>📭 No advertising campaign found.</b>", {
            parse_mode: "HTML",
            ...keyboard()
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
          "<b>📈 ADVERTISING STATISTICS</b>\n" +
          "━━━━━━━━━━━━━━━━━━━━\n\n" +
          "<b>Campaign ID:</b> " + campaign.id + "\n" +
          "<b>Total deliveries:</b> " + stats.total + "\n" +
          "<b>Successful:</b> " + stats.sent + "\n" +
          "<b>Failed:</b> " + stats.failed,
          { parse_mode: "HTML", ...keyboard() }
        );
      }

      if (action === "TOGGLE") {
        const campaign = await getCampaign(userId);

        if (!campaign) {
          return ctx.reply("<b>📝 Create an advertising campaign first.</b>", {
            parse_mode: "HTML",
            ...keyboard()
          });
        }

        if (campaign.status === "active") {
          await pool.query(
            `UPDATE gph_ad_campaigns
             SET status = 'paused', updated_at = NOW()
             WHERE id = $1`,
            [campaign.id]
          );

          return ctx.reply("<b>⏸️ Your campaign has been paused.</b>", {
            parse_mode: "HTML",
            ...keyboard()
          });
        }

        if (campaign.status === "paused") {
          const payment = await pool.query(
            `SELECT id FROM gph_ad_payments
             WHERE campaign_id = $1 AND status = 'confirmed'
             LIMIT 1`,
            [campaign.id]
          );

          if (!payment.rowCount) {
            return ctx.reply(
              "<b>🔒 No confirmed payment found. Your campaign cannot be activated yet.</b>",
              { parse_mode: "HTML", ...keyboard() }
            );
          }

          await pool.query(
            `UPDATE gph_ad_campaigns
             SET status = 'active', updated_at = NOW()
             WHERE id = $1`,
            [campaign.id]
          );

          return ctx.reply("<b>✅ Your campaign has been activated.</b>", {
            parse_mode: "HTML",
            ...keyboard()
          });
        }

        return ctx.reply(
          "<b>🔒 Your campaign is not paid and approved yet. Activation is locked.</b>",
          { parse_mode: "HTML", ...keyboard() }
        );
      }

      if (action === "PAYMENT") {
        return ctx.reply(
          "<b>💳 PAYMENT & ACTIVATION INFORMATION</b>\n" +
          "━━━━━━━━━━━━━━━━━━━━\n\n" +
          "<b>1. Create your advertising campaign.</b>\n" +
          "<b>2. Payment invoice integration is the next development phase.</b>\n" +
          "<b>3. Payment confirmation will be verified automatically.</b>\n" +
          "<b>4. Campaign activation will require confirmed payment.</b>\n\n" +
          "<b>🛡️ Never send payment screenshots or API credentials in this chat.</b>",
          { parse_mode: "HTML", ...keyboard() }
        );
      }
    } catch (err) {
      console.error("[ADVERTISING]", err.message);
      return ctx.reply("<b>⚠️ Something went wrong. Please try again later.</b>", {
        parse_mode: "HTML"
      });
    }
  });

  bot.command("cancel", ctx => {
    if (pending.delete(String(ctx.from.id))) {
      return ctx.reply("<b>❌ Advertising text entry cancelled.</b>", {
        parse_mode: "HTML"
      });
    }
  });

  bot.on("text", async ctx => {
    const userId = String(ctx.from.id);

    if (ctx.chat.type !== "private" || pending.get(userId) !== "ad_text") {
      return;
    }

    const text = ctx.message.text.trim();

    if (text.startsWith("/")) return;

    if (!text || text.length > 3000) {
      return ctx.reply("<b>⚠️ Text must contain 1–3000 characters. Try again.</b>", {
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
        "<b>✅ ADVERTISING TEXT SAVED</b>\n\n" +
        "<b>Your campaign is saved as a draft. Payment confirmation and approval are required before activation.</b>",
        { parse_mode: "HTML", ...keyboard() }
      );
    } catch (err) {
      console.error("[ADVERTISING SAVE]", err.message);
      return ctx.reply("<b>⚠️ Could not save your text. Please try again.</b>", {
        parse_mode: "HTML"
      });
    }
  });
}

module.exports = registerAdvertising;
