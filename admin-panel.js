const { Markup } = require("telegraf");
const { pool } = require("./database");

const pending = new Map();

const B = text => "<b>" + String(text).replace(/[&<>"]/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
})[c]) + "</b>";

function keyboard(rows) {
  return Markup.inlineKeyboard(rows);
}

async function editPendingMessage(ctx, task, message, extra = {}) {
  if (!task?.promptChatId || !task?.promptMessageId) {
    return ctx.reply(message, { parse_mode: "HTML", ...extra });
  }

  try {
    return await ctx.telegram.editMessageText(
      task.promptChatId,
      task.promptMessageId,
      undefined,
      message,
      { parse_mode: "HTML", ...extra }
    );
  } catch (err) {
    if (String(err.message).includes("message is not modified")) return;
    throw err;
  }
}

function homeKeyboard() {
  return keyboard([
    [
      Markup.button.callback("👥 𝗔𝗟𝗟 𝗨𝗦𝗘𝗥𝗦", "OWNER:USERS:0"),
      Markup.button.callback("📊 𝗦𝗧𝗔𝗧𝗜𝗦𝗧𝗜𝗖𝗦", "OWNER:STATS")
    ],
    [
      Markup.button.callback("🚫 𝗕𝗔𝗡 𝗨𝗦𝗘𝗥", "OWNER:BAN"),
      Markup.button.callback("🔓 𝗨𝗡𝗕𝗔𝗡 𝗨𝗦𝗘𝗥", "OWNER:UNBAN")
    ],
    [
      Markup.button.callback("📩 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗥𝗘𝗤𝗨𝗘𝗦𝗧𝗦", "OWNER:SUPPORT:LIST")
    ],
    [
      Markup.button.callback("📢 𝗦𝗘𝗡𝗗 𝗠𝗘𝗦𝗦𝗔𝗚𝗘 𝗧𝗢 𝗔𝗟𝗟 𝗨𝗦𝗘𝗥𝗦", "OWNER:BROADCAST")
    ],
    [
      Markup.button.callback("🔄 𝗥𝗘𝗙𝗥𝗘𝗦𝗛", "OWNER:HOME"),
      Markup.button.callback("❌ 𝗖𝗟𝗢𝗦𝗘", "OWNER:CLOSE")
    ]
  ]);
}

async function getStats() {
  const result = await pool.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE is_banned)::int AS banned
    FROM gph_users
  `);
  return result.rows[0];
}

async function showHome(ctx, edit = false) {
  const stats = await getStats();

  const message =
    B("👑 𝗢𝗪𝗡𝗘𝗥 𝗔𝗗𝗠𝗜𝗡 𝗣𝗔𝗡𝗘𝗟") + "\n" +
    B("━━━━━━━━━━━━━━━━━━━━") + "\n\n" +
    B("👥 Total Registered Users: ") + B(stats.total) + "\n" +
    B("🚫 Banned Users: ") + B(stats.banned) + "\n\n" +
    B("Select an option below.");

  if (edit && ctx.callbackQuery?.message) {
    return ctx.editMessageText(message, {
      parse_mode: "HTML",
      ...homeKeyboard()
    });
  }

  return ctx.reply(message, {
    parse_mode: "HTML",
    ...homeKeyboard()
  });
}

async function showSupportList(ctx) {
  const result = await pool.query(`
    SELECT
      r.id,
      r.telegram_user_id,
      r.username,
      r.display_name,
      r.category,
      r.created_at,
      COALESCE((
        SELECT m.message
        FROM gph_support_messages m
        WHERE m.request_id = r.id
          AND m.sender_role = 'user'
        ORDER BY m.created_at ASC
        LIMIT 1
      ), 'No message') AS user_message
    FROM gph_support_requests r
    WHERE r.status = 'open'
    ORDER BY r.updated_at DESC
    LIMIT 20
  `);

  const currentMessageId = ctx.callbackQuery?.message?.message_id;
  const previousIds = showSupportList.messageIds || [];

  const header =
    B("📩 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗜𝗡𝗕𝗢𝗫") + "\n\n" +
    B("Open requests: ") + B(result.rows.length) + "\n" +
    B("Showing latest 20 open requests.") + "\n" +
    B("Each request has its own Reply and Close buttons below.");

  try {
    await ctx.editMessageText(header, {
      parse_mode: "HTML",
      ...keyboard([
        [
          Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "OWNER:HOME"),
          Markup.button.callback("🔄 𝗥𝗘𝗙𝗥𝗘𝗦𝗛", "OWNER:SUPPORT:LIST")
        ]
      ])
    });
  } catch (err) {
    if (!String(err.message).includes("message is not modified")) {
      throw err;
    }
  }

  // Remove old ticket messages, but keep the message just changed into the header.
  for (const messageId of previousIds) {
    if (messageId === currentMessageId) continue;
    try {
      await ctx.telegram.deleteMessage(ctx.chat.id, messageId);
    } catch (_) {}
  }

  showSupportList.messageIds = [];

  if (!result.rows.length) {
    return ctx.reply(B("There are no open support requests right now."), {
      parse_mode: "HTML"
    });
  }

  for (const ticket of result.rows) {
    const message =
      B("📩 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗥𝗘𝗤𝗨𝗘𝗦𝗧 #") + B(ticket.id) + "\n\n" +
      B("Name: ") + B(ticket.display_name || "Unknown") + "\n" +
      B("Username: ") + B(ticket.username ? "@" + ticket.username : "Not set") + "\n" +
      B("User ID: ") + B(ticket.telegram_user_id) + "\n" +
      B("Category: ") + B(ticket.category) + "\n\n" +
      B("USER MESSAGE:") + "\n" +
      B(String(ticket.user_message).slice(0, 2500));

    try {
      const sent = await ctx.reply(message, {
        parse_mode: "HTML",
        ...keyboard([
          [
            Markup.button.callback(
              "↩️ 𝗥𝗘𝗣𝗟𝗬 𝗧𝗢 𝗨𝗦𝗘𝗥",
              "OWNER:SUPPORT:REPLY:" + ticket.id
            )
          ],
          [
            Markup.button.callback(
              "🔒 𝗖𝗟𝗢𝗦𝗘 𝗥𝗘𝗤𝗨𝗘𝗦𝗧",
              "OWNER:SUPPORT:CLOSE:" + ticket.id
            )
          ]
        ])
      });

      showSupportList.messageIds.push(sent.message_id);
    } catch (err) {
      console.error("[SUPPORT INBOX MESSAGE]", ticket.id, err.message);
    }
  }
}

async function showUser(ctx, id) {
  const result = await pool.query(`
    SELECT telegram_user_id, username, display_name, is_banned
    FROM gph_users
    WHERE telegram_user_id = $1
  `, [id]);

  const user = result.rows[0];

  if (!user) {
    return ctx.editMessageText(B("User not found."), {
      parse_mode: "HTML",
      ...keyboard([
        [Markup.button.callback("⬅️ 𝗨𝗦𝗘𝗥𝗦", "OWNER:USERS:0")],
        [Markup.button.callback("🏠 𝗔𝗗𝗠𝗜𝗡 𝗛𝗢𝗠𝗘", "OWNER:HOME")]
      ])
    });
  }

  return ctx.editMessageText(
    B("👤 𝗨𝗦𝗘𝗥 𝗗𝗘𝗧𝗔𝗜𝗟𝗦") + "\n\n" +
    B("Name: ") + B(user.display_name || "Unknown") + "\n" +
    B("Username: ") + B(user.username ? "@" + user.username : "Not set") + "\n" +
    B("Telegram ID: ") + B(user.telegram_user_id) + "\n" +
    B("Banned: ") + B(user.is_banned ? "YES" : "NO"),
    {
      parse_mode: "HTML",
      ...keyboard([
        [
          Markup.button.callback("🚫 𝗕𝗔𝗡", "OWNER:DO:BAN:" + id),
          Markup.button.callback("🔓 𝗨𝗡𝗕𝗔𝗡", "OWNER:DO:UNBAN:" + id)
        ],
        [Markup.button.callback("⬅️ 𝗨𝗦𝗘𝗥𝗦", "OWNER:USERS:0")],
        [Markup.button.callback("🏠 𝗔𝗗𝗠𝗜𝗡 𝗛𝗢𝗠𝗘", "OWNER:HOME")]
      ])
    }
  );
}

function registerAdmin(bot, ADMIN_ID) {
  const isOwner = ctx =>
    ctx.from &&
    String(ctx.from.id) === String(ADMIN_ID) &&
    ctx.chat?.type === "private";

  // Register private users and enforce bans.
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
              await ctx.answerCbQuery("𝗔𝗰𝗰𝗲𝘀𝘀 𝗿𝗲𝘀𝘁𝗿𝗶𝗰𝘁𝗲𝗱.", {
                show_alert: true
              });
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
      return ctx.answerCbQuery("𝗢𝘄𝗻𝗲𝗿 𝗼𝗻𝗹𝘆.", { show_alert: true });
    }

    await ctx.answerCbQuery();
    const action = ctx.match[1];

    try {
      if (action === "CLOSE") {
        return ctx.deleteMessage();
      }

      if (action === "HOME") {
        return showHome(ctx, true);
      }

      if (action === "CANCEL") {
        pending.delete(String(ctx.from.id));
        return showHome(ctx, true);
      }

      if (action === "SUPPORT:LIST") {
        return showSupportList(ctx);
      }

      if (action.startsWith("SUPPORT:CLOSE:")) {
        const id = Number(action.split(":")[2]);
        if (!Number.isSafeInteger(id) || id <= 0) return;

        await pool.query(`
          UPDATE gph_support_requests
          SET status = 'closed', updated_at = NOW()
          WHERE id = $1
        `, [id]);

        return showSupportList(ctx);
      }

      if (action.startsWith("SUPPORT:REPLY:")) {
        const id = Number(action.split(":")[2]);
        if (!Number.isSafeInteger(id) || id <= 0) return;

        const result = await pool.query(`
          SELECT id, status
          FROM gph_support_requests
          WHERE id = $1
        `, [id]);

        if (!result.rows.length || result.rows[0].status !== "open") {
          return ctx.reply(B("This support request is not open."));
        }

        const task = {
          type: "SUPPORT_REPLY",
          ticketId: id,
          promptChatId: ctx.chat.id,
          promptMessageId: ctx.callbackQuery.message.message_id
        };
        pending.set(String(ctx.from.id), task);

        return ctx.editMessageText(
          B("📩 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗥𝗘𝗣𝗟𝗬") + "\n\n" +
          B("Request: #") + B(id) + "\n" +
          B("Send your reply below. It will be delivered to the user."),
          {
            parse_mode: "HTML",
            ...keyboard([
              [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
            ])
          }
        );
      }

      if (action.startsWith("SUPPORT:OPEN:")) {
        const id = Number(action.split(":")[2]);
        if (!Number.isSafeInteger(id) || id <= 0) {
          return ctx.reply(B("Invalid support request ID."));
        }

        const result = await pool.query(`
          SELECT id, telegram_user_id, username, display_name,
                 category, status, created_at
          FROM gph_support_requests
          WHERE id = $1
        `, [id]);

        const ticket = result.rows[0];
        if (!ticket) {
          return ctx.reply(B("Support request not found."));
        }

        const messages = await pool.query(`
          SELECT sender_role, message, created_at
          FROM gph_support_messages
          WHERE request_id = $1
          ORDER BY created_at DESC
          LIMIT 5
        `, [id]);

        const history = messages.rows.reverse().map(item =>
          B(item.sender_role === "admin" ? "ADMIN: " : "USER: ") +
          B(String(item.message).slice(0, 500))
        ).join("\n\n");

        return ctx.editMessageText(
          B("📩 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗥𝗘𝗤𝗨𝗘𝗦𝗧 #") + B(ticket.id) + "\n\n" +
          B("Name: ") + B(ticket.display_name || "Unknown") + "\n" +
          B("Username: ") + B(ticket.username ? "@" + ticket.username : "Not set") + "\n" +
          B("User ID: ") + B(ticket.telegram_user_id) + "\n" +
          B("Category: ") + B(ticket.category) + "\n" +
          B("Status: ") + B(ticket.status) + "\n\n" +
          B("MESSAGE HISTORY") + "\n" + (history || B("No messages")),
          {
            parse_mode: "HTML",
            ...keyboard([
              [Markup.button.callback("↩️ 𝗥𝗘𝗣𝗟𝗬 𝗧𝗢 𝗨𝗦𝗘𝗥", "OWNER:SUPPORT:REPLY:" + id)],
              [Markup.button.callback("🔒 𝗖𝗟𝗢𝗦𝗘 𝗥𝗘𝗤𝗨𝗘𝗦𝗧", "OWNER:SUPPORT:CLOSE:" + id)],
              [Markup.button.callback("⬅️ 𝗜𝗡𝗕𝗢𝗫", "OWNER:SUPPORT:LIST")]
            ])
          }
        );
      }

      if (action === "BROADCAST") {
        const task = {
          type: "BROADCAST_INPUT",
          promptChatId: ctx.chat.id,
          promptMessageId: ctx.callbackQuery.message.message_id
        };
        pending.set(String(ctx.from.id), task);

        return ctx.editMessageText(
          B("📢 𝗡𝗘𝗪 𝗔𝗡𝗡𝗢𝗨𝗡𝗖𝗘𝗠𝗘𝗡𝗧") + "\n\n" +
          B("Send the announcement text below.") + "\n" +
          B("Maximum length: 3000 characters.") + "\n\n" +
          B("A preview will appear before delivery."),
          {
            parse_mode: "HTML",
            ...keyboard([
              [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
            ])
          }
        );
      }

      if (action === "BROADCAST:SEND") {
        const task = pending.get(String(ctx.from.id));
        if (!task || task.type !== "BROADCAST_CONFIRM") {
          return ctx.editMessageText(
            B("⚠️ 𝗕𝗥𝗢𝗔𝗗𝗖𝗔𝗦𝗧 𝗘𝗫𝗣𝗜𝗥𝗘𝗗") + "\n\n" +
            B("Please start again from the Admin Panel."),
            { parse_mode: "HTML", ...homeKeyboard() }
          );
        }

        pending.delete(String(ctx.from.id));

        const recipients = await pool.query(`
          SELECT telegram_user_id
          FROM gph_users
          WHERE is_banned = FALSE
          ORDER BY telegram_user_id
        `);

        let sent = 0;
        let failed = 0;
        const users = recipients.rows;

        for (let i = 0; i < users.length; i++) {
          try {
            await ctx.telegram.sendMessage(
              String(users[i].telegram_user_id),
              B("📢 𝗔𝗡𝗡𝗢𝗨𝗡𝗖𝗘𝗠𝗘𝗡𝗧") + "\n\n" +
              B(task.text) + "\n\n" +
              B("Replies are not monitored."),
              { parse_mode: "HTML" }
            );
            sent++;
          } catch (err) {
            failed++;
          }

          if ((i + 1) % 20 === 0 && i + 1 < users.length) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }

        return editPendingMessage(
          ctx,
          task,
          B("📢 𝗕𝗥𝗢𝗔𝗗𝗖𝗔𝗦𝗧 𝗖𝗢𝗠𝗣𝗟𝗘𝗧𝗘𝗗") + "\n\n" +
          B("Total recipients: ") + B(users.length) + "\n" +
          B("Successfully sent: ") + B(sent) + "\n" +
          B("Failed: ") + B(failed),
          homeKeyboard()
        );
      }

      if (action === "STATS") {
        const stats = await getStats();

        return ctx.editMessageText(
          B("📊 𝗕𝗢𝗧 𝗦𝗧𝗔𝗧𝗜𝗦𝗧𝗜𝗖𝗦") + "\n\n" +
          B("Total Registered Users: ") + B(stats.total) + "\n" +
          B("Banned Users: ") + B(stats.banned),
          {
            parse_mode: "HTML",
            ...keyboard([
              [Markup.button.callback("⬅️ 𝗕𝗔𝗖𝗞", "OWNER:HOME")]
            ])
          }
        );
      }

      if (action.startsWith("USERS:")) {
        const page = Math.max(0, Number(action.split(":")[1]) || 0);
        const limit = 8;
        const offset = page * limit;

        const result = await pool.query(`
          SELECT telegram_user_id, username, display_name, is_banned
          FROM gph_users
          ORDER BY last_seen_at DESC
          LIMIT $1 OFFSET $2
        `, [limit, offset]);

        const buttons = result.rows.map(user => [
          Markup.button.callback(
            (user.is_banned ? "🚫 " : "👤 ") +
              "𝗨𝗦𝗘𝗥 " + String(user.telegram_user_id),
            "OWNER:USER:" + user.telegram_user_id
          )
        ]);

        const nav = [];

        if (page > 0) {
          nav.push(
            Markup.button.callback("⬅️ 𝗣𝗥𝗘𝗩", `OWNER:USERS:${page - 1}`)
          );
        }

        if (result.rows.length === limit) {
          nav.push(
            Markup.button.callback("𝗡𝗘𝗫𝗧 ➡️", `OWNER:USERS:${page + 1}`)
          );
        }

        if (nav.length) buttons.push(nav);

        buttons.push([
          Markup.button.callback("⬅️ 𝗔𝗗𝗠𝗜𝗡 𝗛𝗢𝗠𝗘", "OWNER:HOME")
        ]);

        const list = result.rows.length
          ? result.rows.map((user, i) =>
              B(`${offset + i + 1}. ${user.display_name || "User"}`) +
              "\n" + B("ID: ") + B(user.telegram_user_id) +
              "\n" + B(user.is_banned ? "🚫 BANNED" : "✅ ACTIVE")
            ).join("\n\n")
          : B("No users found on this page.");

        return ctx.editMessageText(
          B("👥 𝗥𝗘𝗚𝗜𝗦𝗧𝗘𝗥𝗘𝗗 𝗨𝗦𝗘𝗥𝗦") + "\n\n" + list,
          { parse_mode: "HTML", ...keyboard(buttons) }
        );
      }

      if (action.startsWith("USER:")) {
        const id = action.slice(5);
        if (!/^\d{5,20}$/.test(id)) return;
        return showUser(ctx, id);
      }

      if (action.startsWith("DO:")) {
        const [, operation, id] = action.split(":");

        if (!/^\d{5,20}$/.test(id || "")) return;
        if (!["BAN", "UNBAN"].includes(operation)) return;

        await pool.query(`
          UPDATE gph_users
          SET is_banned = $2
          WHERE telegram_user_id = $1
        `, [id, operation === "BAN"]);

        return showUser(ctx, id);
      }

      if (action === "BAN" || action === "UNBAN") {
        pending.set(String(ctx.from.id), {
          type: "USER_ACTION",
          action,
          promptChatId: ctx.chat.id,
          promptMessageId: ctx.callbackQuery.message.message_id
        });

        return ctx.editMessageText(
          B("👤 𝗨𝗦𝗘𝗥 𝗔𝗖𝗖𝗢𝗨𝗡𝗧 𝗔𝗖𝗧𝗜𝗢𝗡") + "\n\n" +
          B("Action: ") + B(action) + "\n" +
          B("Send the Telegram User ID below."),
          {
            parse_mode: "HTML",
            ...keyboard([
              [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
            ])
          }
        );
      }
    } catch (err) {
      console.error("[ADMIN ACTION]", err.message);
      return ctx.reply(B("Admin action failed. Please try again."));
    }
  });

  bot.on("text", async (ctx, next) => {
    if (!isOwner(ctx)) return next();

    const userId = String(ctx.from.id);
    const task = pending.get(userId);

    if (!task || ctx.message.text.startsWith("/")) return next();

    if (task.type === "BROADCAST_INPUT") {
      const message = ctx.message.text.trim();

      if (!message || message.length > 3000) {
        return editPendingMessage(
          ctx, task,
          B("⚠️ 𝗜𝗡𝗩𝗔𝗟𝗜𝗗 𝗔𝗡𝗡𝗢𝗨𝗡𝗖𝗘𝗠𝗘𝗡𝗧") + "\n\n" +
          B("Please send a message containing 1–3000 characters."),
          keyboard([
            [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
          ])
        );
      }

      pending.set(userId, {
        ...task,
        type: "BROADCAST_CONFIRM",
        text: message
      });

      return editPendingMessage(
        ctx, task,
        B("📢 BROADCAST PREVIEW") + "\n\n" +
        B(message) + "\n\n" +
        B("This will be sent to all registered, non-banned users.") + "\n" +
        B("Confirm only when you are ready."),
        keyboard([
          [Markup.button.callback("✅ 𝗖𝗢𝗡𝗙𝗜𝗥𝗠 & 𝗦𝗘𝗡𝗗", "OWNER:BROADCAST:SEND")],
          [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
        ])
      );
    }

    if (task.type === "SUPPORT_REPLY") {
      const message = ctx.message.text.trim();

      if (!message || message.length > 3000) {
        return editPendingMessage(
          ctx, task,
          B("⚠️ INVALID REPLY") + "\n\n" +
          B("Please send a reply containing 1–3000 characters."),
          keyboard([
            [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
          ])
        );
      }

      pending.delete(userId);

      try {
        const result = await pool.query(`
          SELECT id, status, telegram_user_id
          FROM gph_support_requests
          WHERE id = $1
        `, [task.ticketId]);

        const ticket = result.rows[0];

        if (!ticket || ticket.status !== "open") {
          return editPendingMessage(
            ctx, task,
            B("⚠️ 𝗦𝗨𝗣𝗣𝗢𝗥𝗧 𝗥𝗘𝗤𝗨𝗘𝗦𝗧 𝗖𝗟𝗢𝗦𝗘𝗗") + "\n\n" +
            B("This ticket is no longer open. No reply was sent."),
            homeKeyboard()
          );
        }

        await pool.query(`
          INSERT INTO gph_support_messages
            (request_id, sender_role, sender_user_id, message)
          VALUES ($1, 'admin', $2, $3)
        `, [task.ticketId, ctx.from.id, message]);

        await pool.query(`
          UPDATE gph_support_requests
          SET updated_at = NOW()
          WHERE id = $1
        `, [task.ticketId]);

        await ctx.telegram.sendMessage(
          String(ticket.telegram_user_id),
          B("📩 SUPPORT TEAM REPLY") + "\n\n" +
          B(message) + "\n\n" +
          B("This is a one-way support response. Replies are disabled."),
          { parse_mode: "HTML" }
        );

        return editPendingMessage(
          ctx, task,
          B("✅ SUPPORT REPLY SENT") + "\n\n" +
          B("Request: #") + B(task.ticketId),
          homeKeyboard()
        );
      } catch (err) {
        console.error("[SUPPORT REPLY]", err.message);
        return editPendingMessage(
          ctx, task,
          B("⚠️ REPLY COULD NOT BE CONFIRMED") + "\n\n" +
          B("Check the ticket history before trying again."),
          homeKeyboard()
        );
      }
    }

    if (task.type !== "USER_ACTION") return next();

    const id = ctx.message.text.trim();

    if (!/^\d{5,20}$/.test(id)) {
      return editPendingMessage(
        ctx, task,
        B("⚠️ INVALID USER ID") + "\n\n" +
        B("Please send a valid numeric Telegram User ID."),
        keyboard([
          [Markup.button.callback("❌ 𝗖𝗔𝗡𝗖𝗘𝗟", "OWNER:CANCEL")]
        ])
      );
    }

    pending.delete(userId);

    try {
      const result = await pool.query(`
        UPDATE gph_users
        SET is_banned = $2
        WHERE telegram_user_id = $1
        RETURNING telegram_user_id
      `, [id, task.action === "BAN"]);

      if (!result.rows.length) {
        return editPendingMessage(
          ctx, task,
          B("⚠️ USER NOT FOUND") + "\n\n" +
          B("This user is not registered in the database."),
          homeKeyboard()
        );
      }

      return editPendingMessage(
        ctx, task,
        B("✅ ACTION COMPLETED") + "\n\n" +
        B("User ID: ") + B(id) + "\n" +
        B("Action: ") + B(task.action),
        homeKeyboard()
      );
    } catch (err) {
      console.error("[ADMIN INPUT]", err.message);
      return editPendingMessage(
        ctx, task,
        B("⚠️ ACTION COULD NOT BE COMPLETED") + "\n\n" +
        B("Please try again from the Admin Panel."),
        homeKeyboard()
      );
    }
  });
}

module.exports = registerAdmin;
