const { Markup } = require("telegraf");
const { pool } = require("./database");

const pending = new Map();

const B = text => "<b>" + String(text).replace(/[&<>"]/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
})[c]) + "</b>";

function keyboard(rows) {
  return Markup.inlineKeyboard(rows);
}

function homeKeyboard() {
  return keyboard([
    [
      Markup.button.callback("👥 𝗔𝗟𝗟 𝗨𝗦𝗘𝗥𝗦", "OWNER:USERS:0"),
      Markup.button.callback("💎 𝗣𝗥𝗘𝗠𝗜𝗨𝗠", "OWNER:PREMIUM:0")
    ],
    [
      Markup.button.callback("➕ 𝗔𝗖𝗧𝗜𝗩𝗔𝗧𝗘", "OWNER:ACTIVATE"),
      Markup.button.callback("➖ 𝗗𝗘𝗔𝗖𝗧𝗜𝗩𝗔𝗧𝗘", "OWNER:DEACTIVATE")
    ],
    [
      Markup.button.callback("🚫 𝗕𝗔𝗡 𝗨𝗦𝗘𝗥", "OWNER:BAN"),
      Markup.button.callback("🔓 𝗨𝗡𝗕𝗔𝗡 𝗨𝗦𝗘𝗥", "OWNER:UNBAN")
    ],
    [
      Markup.button.callback("📢 𝗔𝗗𝗦 𝗢𝗙𝗙", "OWNER:ADSOFF"),
      Markup.button.callback("📢 𝗔𝗗𝗦 𝗢𝗡", "OWNER:ADSON")
    ],
    [
      Markup.button.callback("📊 𝗦𝗧𝗔𝗧𝗜𝗦𝗧𝗜𝗖𝗦", "OWNER:STATS"),
      Markup.button.callback("🔄 𝗥𝗘𝗙𝗥𝗘𝗦𝗛", "OWNER:HOME")
    ],
    [Markup.button.callback("❌ 𝗖𝗟𝗢𝗦𝗘", "OWNER:CLOSE")]
  ]);
}

async function showHome(ctx, edit = false) {
  const r = await pool.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE is_banned)::int AS banned,
      COUNT(*) FILTER (WHERE NOT ads_enabled)::int AS ads_off
    FROM gph_users
  `);
  const p = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE expires_at > NOW())::int AS active,
      COUNT(*) FILTER (WHERE expires_at <= NOW())::int AS expired
    FROM gph_ad_subscriptions
  `);

  const u = r.rows[0];
  const premium = p.rows[0];

  const message =
    B("👑 OWNER ADMIN PANEL") + "\n" +
    B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
    B("👥 Total Registered Users: ") + B(u.total) + "\n" +
    B("💎 Active Premium: ") + B(premium.active) + "\n" +
    B("⌛ Expired Premium: ") + B(premium.expired) + "\n" +
    B("🚫 Banned Users: ") + B(u.banned) + "\n" +
    B("📢 Ads Disabled: ") + B(u.ads_off) + "\n\n" +
    B("Select an option below.");

  if (edit && ctx.callbackQuery?.message) {
    return ctx.editMessageText(message, {
      parse_mode: "HTML",
      ...homeKeyboard()
    });
  }
  return ctx.reply(message, { parse_mode: "HTML", ...homeKeyboard() });
}

function registerAdmin(bot, ADMIN_ID) {
  const isOwner = ctx =>
    ctx.from && String(ctx.from.id) === String(ADMIN_ID) &&
    ctx.chat?.type === "private";

  // Register users and block banned users before other handlers.
  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.from.is_bot || !ctx.chat) return next();

    if (ctx.chat.type === "private") {
      try {
        await pool.query(`
          INSERT INTO gph_users
            (telegram_user_id, username, display_name, last_seen_at)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (telegram_user_id)
          DO UPDATE SET
            username = EXCLUDED.username,
            display_name = EXCLUDED.display_name,
            last_seen_at = NOW()
        `, [
          String(ctx.from.id),
          ctx.from.username || null,
          ctx.from.first_name || ""
        ]);

        if (!isOwner(ctx)) {
          const result = await pool.query(
            "SELECT is_banned FROM gph_users WHERE telegram_user_id = $1",
            [String(ctx.from.id)]
          );
          if (result.rows[0]?.is_banned) {
            if (ctx.callbackQuery) {
              await ctx.answerCbQuery("Access restricted.", { show_alert: true });
            } else if (ctx.message) {
              await ctx.reply(B("🚫 Your access to this bot is restricted."));
            }
            return;
          }
        }
      } catch (err) {
        console.error("[USER REGISTRY]", err.message);
      }
    }
    return next();
  });

  bot.command("admin", async ctx => {
    if (!isOwner(ctx)) return;
    try {
      return await showHome(ctx);
    } catch (err) {
      console.error("[ADMIN PANEL]", err.message);
      return ctx.reply(B("Could not load Admin Panel. Please try again."));
    }
  });

  bot.action(/^OWNER:(.+)$/, async ctx => {
    if (!isOwner(ctx)) {
      return ctx.answerCbQuery("Owner only.", { show_alert: true });
    }

    await ctx.answerCbQuery();
    const action = ctx.match[1];

    try {
      if (action === "CLOSE") {
        return ctx.deleteMessage();
      }

      if (action === "HOME") return showHome(ctx, true);

      if (action === "STATS") {
        const r = await pool.query(`
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE is_banned)::int AS banned,
            COUNT(*) FILTER (WHERE ads_enabled)::int AS ads_on,
            COUNT(*) FILTER (WHERE NOT ads_enabled)::int AS ads_off
          FROM gph_users
        `);
        const p = await pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE expires_at > NOW())::int AS active,
            COUNT(*) FILTER (WHERE expires_at <= NOW())::int AS expired
          FROM gph_ad_subscriptions
        `);
        const a = r.rows[0], pr = p.rows[0];
        return ctx.editMessageText(
          B("📊 BOT STATISTICS") + "\n\n" +
          B("Total users: ") + B(a.total) + "\n" +
          B("Active Premium: ") + B(pr.active) + "\n" +
          B("Expired Premium: ") + B(pr.expired) + "\n" +
          B("Banned: ") + B(a.banned) + "\n" +
          B("Ads ON: ") + B(a.ads_on) + "\n" +
          B("Ads OFF: ") + B(a.ads_off),
          { parse_mode: "HTML", ...keyboard([
            [Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "OWNER:HOME")]
          ]) }
        );
      }

      if (action.startsWith("USERS:") || action.startsWith("PREMIUM:")) {
        const [kind, pageText] = action.split(":");
        const page = Math.max(0, Number(pageText) || 0);
        const limit = 8;
        const offset = page * limit;

        const result = kind === "PREMIUM"
          ? await pool.query(`
              SELECT u.telegram_user_id, u.username, u.display_name,
                     u.is_banned, u.ads_enabled, s.expires_at
              FROM gph_ad_subscriptions s
              LEFT JOIN gph_users u USING (telegram_user_id)
              WHERE s.expires_at > NOW()
              ORDER BY s.expires_at DESC
              LIMIT $1 OFFSET $2
            `, [limit, offset])
          : await pool.query(`
              SELECT telegram_user_id, username, display_name,
                     is_banned, ads_enabled, NULL AS expires_at
              FROM gph_users
              ORDER BY last_seen_at DESC
              LIMIT $1 OFFSET $2
            `, [limit, offset]);

        const buttons = result.rows.map(user => [
          Markup.button.callback(
            (user.is_banned ? "🚫 " : "👤 ") + String(user.telegram_user_id),
            "OWNER:USER:" + user.telegram_user_id
          )
        ]);

        const nav = [];
        if (page > 0) nav.push(Markup.button.callback("⬅️ 𝗣𝗥𝗘𝗩", `OWNER:${kind}:${page - 1}`));
        if (result.rows.length === limit) nav.push(Markup.button.callback("𝗡𝗘𝗫𝗧 ➡️", `OWNER:${kind}:${page + 1}`));
        if (nav.length) buttons.push(nav);
        buttons.push([Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "OWNER:HOME")]);

        const heading = kind === "PREMIUM" ? "💎 ACTIVE PREMIUM USERS" : "👥 REGISTERED USERS";
        return ctx.editMessageText(
          B(heading) + "\n\n" +
          (result.rows.length
            ? result.rows.map((u, i) =>
                B(`${offset + i + 1}. ${u.display_name || "User"}`) +
                "\n" + B("ID: ") + B(u.telegram_user_id) +
                " | " + B(u.is_banned ? "BANNED" : "ACTIVE") +
                " | " + B(u.ads_enabled ? "ADS ON" : "ADS OFF")
              ).join("\n\n")
            : B("No users found on this page.")),
          { parse_mode: "HTML", ...keyboard(buttons) }
        );
      }

      if (action.startsWith("USER:")) {
        const id = action.slice(5);
        const result = await pool.query(`
          SELECT u.*, s.expires_at,
                 (s.expires_at > NOW()) AS premium_active
          FROM gph_users u
          LEFT JOIN gph_ad_subscriptions s USING (telegram_user_id)
          WHERE u.telegram_user_id = $1
        `, [id]);
        const u = result.rows[0];
        if (!u) return ctx.reply(B("User not found."));

        return ctx.editMessageText(
          B("👤 USER MANAGEMENT") + "\n\n" +
          B("Name: ") + B(u.display_name || "Unknown") + "\n" +
          B("Username: ") + B(u.username ? "@" + u.username : "Not set") + "\n" +
          B("ID: ") + B(id) + "\n" +
          B("Premium: ") + B(u.premium_active ? "ACTIVE" : "INACTIVE") + "\n" +
          B("Banned: ") + B(u.is_banned ? "YES" : "NO") + "\n" +
          B("Ads: ") + B(u.ads_enabled ? "ENABLED" : "DISABLED"),
          { parse_mode: "HTML", ...keyboard([
            [
              Markup.button.callback("💎 𝗔𝗖𝗧𝗜𝗩𝗔𝗧𝗘", "OWNER:DO:ACTIVATE:" + id),
              Markup.button.callback("➖ 𝗗𝗘𝗔𝗖𝗧𝗜𝗩𝗔𝗧𝗘", "OWNER:DO:DEACTIVATE:" + id)
            ],
            [
              Markup.button.callback("🚫 𝗕𝗔𝗡", "OWNER:DO:BAN:" + id),
              Markup.button.callback("🔓 𝗨𝗡𝗕𝗔𝗡", "OWNER:DO:UNBAN:" + id)
            ],
            [
              Markup.button.callback("📢 𝗔𝗗𝗦 𝗢𝗙𝗙", "OWNER:DO:ADSOFF:" + id),
              Markup.button.callback("📢 𝗔𝗗𝗦 𝗢𝗡", "OWNER:DO:ADSON:" + id)
            ],
            [Markup.button.callback("⬅️ 𝗨𝗦𝗘𝗥𝗦", "OWNER:USERS:0")],
            [Markup.button.callback("🏠 𝗔𝗗𝗠𝗜𝗡 𝗛𝗢𝗠𝗘", "OWNER:HOME")]
          ]) }
        );
      }

      if (action.startsWith("DO:")) {
        const [, operation, id] = action.split(":");
        if (!/^\d{5,20}$/.test(id || "")) return;

        if (operation === "ACTIVATE") {
          await pool.query(`
            INSERT INTO gph_ad_subscriptions
              (telegram_user_id, activated_at, expires_at, activated_by)
            VALUES ($1, NOW(), NOW() + INTERVAL '30 days', $2)
            ON CONFLICT (telegram_user_id)
            DO UPDATE SET activated_at = NOW(),
                          expires_at = NOW() + INTERVAL '30 days',
                          activated_by = EXCLUDED.activated_by
          `, [id, ADMIN_ID]);
        } else if (operation === "DEACTIVATE") {
          await pool.query("DELETE FROM gph_ad_subscriptions WHERE telegram_user_id = $1", [id]);
        } else if (operation === "BAN" || operation === "UNBAN") {
          await pool.query(
            "UPDATE gph_users SET is_banned = $2 WHERE telegram_user_id = $1",
            [id, operation === "BAN"]
          );
        } else if (operation === "ADSOFF" || operation === "ADSON") {
          await pool.query(
            "UPDATE gph_users SET ads_enabled = $2 WHERE telegram_user_id = $1",
            [id, operation === "ADSON"]
          );
        } else {
          return;
        }

        await ctx.answerCbQuery("Updated successfully.");
        const result = await pool.query(`
          SELECT u.*, s.expires_at,
                 (s.expires_at > NOW()) AS premium_active
          FROM gph_users u
          LEFT JOIN gph_ad_subscriptions s USING (telegram_user_id)
          WHERE u.telegram_user_id = $1
        `, [id]);
        const u = result.rows[0];
        return ctx.editMessageText(
          B("✅ USER UPDATED") + "\n\n" +
          B("ID: ") + B(id) + "\n" +
          B("Premium: ") + B(u.premium_active ? "ACTIVE" : "INACTIVE") + "\n" +
          B("Banned: ") + B(u.is_banned ? "YES" : "NO") + "\n" +
          B("Ads: ") + B(u.ads_enabled ? "ON" : "OFF"),
          { parse_mode: "HTML", ...keyboard([
            [Markup.button.callback("👤 𝗨𝗦𝗘𝗥 𝗗𝗘𝗧𝗔𝗜𝗟𝗦", "OWNER:USER:" + id)],
            [Markup.button.callback("🏠 𝗔𝗗𝗠𝗜𝗡 𝗛𝗢𝗠𝗘", "OWNER:HOME")]
          ]) }
        );
      }

      if (["ACTIVATE", "DEACTIVATE", "BAN", "UNBAN", "ADSOFF", "ADSON"].includes(action)) {
        pending.set(String(ctx.from.id), action);
        return ctx.reply(
          B("Send the Telegram User ID to continue.") + "\n" +
          B("Action: ") + B(action),
          { parse_mode: "HTML", ...keyboard([
            [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
          ]) }
        );
      }

      if (action === "CANCEL") {
        pending.delete(String(ctx.from.id));
        return showHome(ctx);
      }
    } catch (err) {
      console.error("[ADMIN ACTION]", err.message);
      return ctx.reply(B("Admin action failed. Please try again."));
    }
  });

  bot.on("text", async (ctx, next) => {
    if (!isOwner(ctx)) return next();
    const action = pending.get(String(ctx.from.id));
    if (!action || ctx.message.text.startsWith("/")) return next();

    const id = ctx.message.text.trim();
    if (!/^\d{5,20}$/.test(id)) {
      return ctx.reply(B("Please send a valid numeric Telegram User ID."));
    }
    pending.delete(String(ctx.from.id));

    try {
      if (action === "ACTIVATE") {
        await pool.query(`
          INSERT INTO gph_ad_subscriptions
            (telegram_user_id, activated_at, expires_at, activated_by)
          VALUES ($1, NOW(), NOW() + INTERVAL '30 days', $2)
          ON CONFLICT (telegram_user_id)
          DO UPDATE SET activated_at = NOW(),
                        expires_at = NOW() + INTERVAL '30 days',
                        activated_by = EXCLUDED.activated_by
        `, [id, ADMIN_ID]);
      } else if (action === "DEACTIVATE") {
        await pool.query("DELETE FROM gph_ad_subscriptions WHERE telegram_user_id = $1", [id]);
      } else if (action === "BAN" || action === "UNBAN") {
        await pool.query(`
          INSERT INTO gph_users (telegram_user_id, is_banned)
          VALUES ($1, $2)
          ON CONFLICT (telegram_user_id)
          DO UPDATE SET is_banned = EXCLUDED.is_banned
        `, [id, action === "BAN"]);
      } else if (action === "ADSOFF" || action === "ADSON") {
        await pool.query(`
          INSERT INTO gph_users (telegram_user_id, ads_enabled)
          VALUES ($1, $2)
          ON CONFLICT (telegram_user_id)
          DO UPDATE SET ads_enabled = EXCLUDED.ads_enabled
        `, [id, action === "ADSON"]);
      }

      return ctx.reply(
        B("✅ ACTION COMPLETED") + "\n" +
        B("User ID: ") + B(id) + "\n" +
        B("Action: ") + B(action),
        { parse_mode: "HTML", ...homeKeyboard() }
      );
    } catch (err) {
      console.error("[ADMIN INPUT]", err.message);
      return ctx.reply(B("Could not complete the action."));
    }
  });
}

module.exports = registerAdmin;
