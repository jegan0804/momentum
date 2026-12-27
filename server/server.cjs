const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // Keep DATE values as "YYYY-MM-DD" so time zones can't shift the day
  dateStrings: ["DATE"],
  // Online MySQL hosts require an encrypted connection
  ssl: process.env.MYSQL_SSL === "true"
    ? {
        minVersion: "TLSv1.2",
        ca: process.env.MYSQL_CA || undefined,
      }
    : undefined,
});

const JWT_SECRET = process.env.JWT_SECRET;
const PORT = Number(process.env.PORT || 5000);

if (!JWT_SECRET) {
  console.error("JWT_SECRET is not set");
  process.exit(1);
}

function createToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, JWT_SECRET);

    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      error: "Invalid or expired token",
    });
  }
}

/* ---------------- HEALTH ---------------- */

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      message: "Momentum backend is running",
      database: "connected",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Database connection failed",
    });
  }
});

/* ---------------- AUTH ---------------- */

app.post("/api/auth/signup", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({
        error: "Username, email and password are required",
      });
    }

    const normalizedUsername = username.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedUsername.length < 3) {
      return res.status(400).json({
        error: "Username must be at least 3 characters",
      });
    }

    if (normalizedUsername.length > 50) {
      return res.status(400).json({
        error: "Username must be 50 characters or less",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: "Password must be at least 6 characters",
      });
    }

    const [existingEmail] = await pool.query(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [normalizedEmail]
    );

    if (existingEmail.length > 0) {
      return res.status(409).json({
        error: "An account with this email already exists",
      });
    }

    const [existingUsername] = await pool.query(
      "SELECT id FROM users WHERE username = ? LIMIT 1",
      [normalizedUsername]
    );

    if (existingUsername.length > 0) {
      return res.status(409).json({
        error: "Username already taken",
      });
    }

    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 12);

    await pool.query(
      "INSERT INTO users (id, username, email, password_hash) VALUES (?, ?, ?, ?)",
      [
        id,
        normalizedUsername,
        normalizedEmail,
        passwordHash,
      ]
    );

    const user = {
      id,
      username: normalizedUsername,
      email: normalizedEmail,
    };

    res.status(201).json({
      user,
      token: createToken(user),
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to create account",
    });
  }
});

/* LOGIN LIMIT: 10 wrong passwords per username in 15 minutes */

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map();

function limitLogin(req, res, next) {
  const name = String(req.body?.username || "").trim().toLowerCase();
  const now = Date.now();

  for (const [key, entry] of loginAttempts) {
    if (entry.resetAt <= now) loginAttempts.delete(key);
  }

  const entry = loginAttempts.get(name) || { count: 0, resetAt: now + WINDOW_MS };

  if (entry.count >= MAX_ATTEMPTS) {
    const minutes = Math.ceil((entry.resetAt - now) / 60000);

    return res.status(429).json({
      error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    });
  }

  // Counted before the password check, so parallel guesses are limited too
  entry.count += 1;
  loginAttempts.set(name, entry);
  req.loginName = name;
  next();
}

/* LOGIN USING USERNAME + PASSWORD */

app.post("/api/auth/login", limitLogin, async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        error: "Username and password are required",
      });
    }

    const normalizedUsername = username.trim();

    const [rows] = await pool.query(
      "SELECT id, username, email, password_hash FROM users WHERE username = ? LIMIT 1",
      [normalizedUsername]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        error: "Invalid username or password",
      });
    }

    const user = rows[0];

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        error: "Invalid username or password",
      });
    }

    loginAttempts.delete(req.loginName);

    const safeUser = {
      id: user.id,
      username: user.username,
      email: user.email,
    };

    res.json({
      user: safeUser,
      token: createToken(safeUser),
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to log in",
    });
  }
});

/* ---------------- HABITS ---------------- */

app.get("/api/habits", authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, user_id, name, color, active, created_at FROM habits WHERE user_id = ? ORDER BY created_at ASC",
      [req.user.id]
    );

    res.json(rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to load habits",
    });
  }
});

app.post("/api/habits", authenticate, async (req, res) => {
  try {
    const { name, color } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        error: "Habit name is required",
      });
    }

    const [countRows] = await pool.query(
      "SELECT COUNT(*) AS count FROM habits WHERE user_id = ? AND active = TRUE",
      [req.user.id]
    );

    if (countRows[0].count >= 5) {
      return res.status(400).json({
        error: "You can have a maximum of 5 active habits",
      });
    }

    const id = crypto.randomUUID();

    await pool.query(
      "INSERT INTO habits (id, user_id, name, color, active) VALUES (?, ?, ?, ?, TRUE)",
      [
        id,
        req.user.id,
        name.trim(),
        color || null,
      ]
    );

    const [rows] = await pool.query(
      "SELECT id, user_id, name, color, active, created_at FROM habits WHERE id = ?",
      [id]
    );

    res.status(201).json(rows[0]);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to create habit",
    });
  }
});

app.put("/api/habits/:id", authenticate, async (req, res) => {
  try {
    const { name, color, active } = req.body;

    const [result] = await pool.query(
      "UPDATE habits SET name = COALESCE(?, name), color = COALESCE(?, color), active = COALESCE(?, active) WHERE id = ? AND user_id = ?",
      [
        name ? name.trim() : null,
        color ?? null,
        active ?? null,
        req.params.id,
        req.user.id,
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        error: "Habit not found",
      });
    }

    const [rows] = await pool.query(
      "SELECT id, user_id, name, color, active, created_at FROM habits WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );

    res.json(rows[0]);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to update habit",
    });
  }
});

app.delete("/api/habits/:id", authenticate, async (req, res) => {
  try {
    const [result] = await pool.query(
      "DELETE FROM habits WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        error: "Habit not found",
      });
    }

    res.json({
      message: "Habit deleted successfully",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to delete habit",
    });
  }
});

/* ---------------- HABIT LOGS ---------------- */

app.get("/api/habit-logs", authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, habit_id, user_id, log_date, completed, created_at FROM habit_logs WHERE user_id = ? ORDER BY log_date ASC",
      [req.user.id]
    );

    res.json(rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to load habit logs",
    });
  }
});

app.put(
  "/api/habit-logs/:habitId/:date",
  authenticate,
  async (req, res) => {
    try {
      const { completed } = req.body;

      const [habitRows] = await pool.query(
        "SELECT id FROM habits WHERE id = ? AND user_id = ? LIMIT 1",
        [req.params.habitId, req.user.id]
      );

      if (habitRows.length === 0) {
        return res.status(404).json({
          error: "Habit not found",
        });
      }

      const [existingRows] = await pool.query(
        "SELECT id FROM habit_logs WHERE habit_id = ? AND log_date = ? LIMIT 1",
        [req.params.habitId, req.params.date]
      );

      if (existingRows.length > 0) {
        await pool.query(
          "UPDATE habit_logs SET completed = ? WHERE id = ?",
          [
            Boolean(completed),
            existingRows[0].id,
          ]
        );
      } else {
        const id = crypto.randomUUID();

        await pool.query(
          "INSERT INTO habit_logs (id, habit_id, user_id, log_date, completed) VALUES (?, ?, ?, ?, ?)",
          [
            id,
            req.params.habitId,
            req.user.id,
            req.params.date,
            Boolean(completed),
          ]
        );
      }

      const [rows] = await pool.query(
        "SELECT id, habit_id, user_id, log_date, completed, created_at FROM habit_logs WHERE habit_id = ? AND log_date = ? LIMIT 1",
        [req.params.habitId, req.params.date]
      );

      res.json(rows[0]);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        error: "Unable to update habit log",
      });
    }
  }
);

/* ---------------- WEBSITE ---------------- */

const distPath = path.join(__dirname, "..", "dist");

app.use(express.static(distPath));

// Let React Router handle pages such as /dashboard
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    return next();
  }

  res.sendFile(path.join(distPath, "index.html"));
});

/* ---------------- START SERVER ---------------- */

// Create any missing tables, then start the server
async function start() {
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

  for (const statement of schema.split(";")) {
    if (statement.trim()) {
      await pool.query(statement);
    }
  }

  app.listen(PORT, () => {
    console.log("Momentum backend running on http://localhost:" + PORT);
  });
}

start().catch((error) => {
  console.error("Could not set up the database:", error.message);
  process.exit(1);
});
