// Медовый лабиринт — API для лидерборда (Worker в классическом формате)
// Endpoint: GET /scores, POST /scores

const ALLOWED_ORIGINS = [
  "https://mrrevo36-rgb.github.io",
  "http://localhost",
  "http://127.0.0.1",
];

const MAX_NICKNAME = 20;
const MAX_SCORE = 1000000;
const TOP_LIMIT = 10;

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  } else {
    headers["Access-Control-Allow-Origin"] = "*";
  }
  return headers;
}

function json(data, status) {
  status = status || 200;
  return new Response(JSON.stringify(data), {
    status: status,
    headers: Object.assign({ "Content-Type": "application/json" }, corsHeaders({ headers: new Headers() })),
  });
}

function error(msg, status) {
  status = status || 400;
  return json({ error: msg }, status);
}

async function handleGetScores(env) {
  try {
    const result = await env.DB.prepare(
      "SELECT nickname, score, level, created_at FROM scores ORDER BY score DESC, created_at ASC LIMIT " + TOP_LIMIT
    ).all();
    return new Response(JSON.stringify({ scores: result.results }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "Database error: " + e.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function handlePostScores(request, env) {
  try {
    const body = await request.json();
    const nickname = String(body.nickname || "").trim();
    const score = parseInt(body.score, 10);
    const level = String(body.level || "easy");

    if (!nickname || nickname.length > MAX_NICKNAME) {
      return new Response(JSON.stringify({ error: "Nickname must be 1-" + MAX_NICKNAME + " chars" }), {
        status: 400, headers: { "Content-Type": "application/json" }
      });
    }
    if (isNaN(score) || score < 0 || score > MAX_SCORE) {
      return new Response(JSON.stringify({ error: "Score must be 0-" + MAX_SCORE }), {
        status: 400, headers: { "Content-Type": "application/json" }
      });
    }
    if (["easy", "medium", "hard"].indexOf(level) === -1) {
      return new Response(JSON.stringify({ error: "Level must be easy, medium, or hard" }), {
        status: 400, headers: { "Content-Type": "application/json" }
      });
    }

    const insertResult = await env.DB.prepare(
      "INSERT INTO scores (nickname, score, level) VALUES (?1, ?2, ?3)"
    ).bind(nickname, score, level).run();

    const rankResult = await env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM scores WHERE score > ?1"
    ).bind(score).first();

    const rank = (rankResult && rankResult.cnt) ? rankResult.cnt + 1 : 1;

    return new Response(JSON.stringify({
      ok: true,
      id: insertResult.meta.last_row_id,
      rank: rank,
      in_top_10: rank <= TOP_LIMIT,
    }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request: " + e.message }), {
      status: 400, headers: { "Content-Type": "application/json" }
    });
  }
}

const handler = {
  fetch: async function(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS preflight
    if (request.method === "OPTIONS") {
      const h = {};
      const origin = request.headers.get("Origin");
      h["Access-Control-Allow-Origin"] = ALLOWED_ORIGINS.includes(origin) ? origin : "*";
      h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
      h["Access-Control-Allow-Headers"] = "Content-Type";
      h["Access-Control-Max-Age"] = "86400";
      return new Response(null, { headers: h });
    }

    // Добавить CORS в ответ
    const doFetch = async () => {
      if (request.method === "GET" && path === "/scores") {
        return handleGetScores(env);
      }
      if (request.method === "POST" && path === "/scores") {
        return handlePostScores(request, env);
      }
      if (request.method === "GET" && (path === "/" || path === "/health")) {
        return new Response(JSON.stringify({ status: "ok", service: "medovyy-labirint-api" }), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404, headers: { "Content-Type": "application/json" }
      });
    };

    const response = await doFetch();

    // Добавить CORS-заголовки
    const newHeaders = new Headers(response.headers);
    const origin = request.headers.get("Origin");
    if (origin) {
      newHeaders.set("Access-Control-Allow-Origin", ALLOWED_ORIGINS.includes(origin) ? origin : "*");
      if (ALLOWED_ORIGINS.includes(origin)) {
        newHeaders.set("Access-Control-Allow-Credentials", "true");
      }
    }
    newHeaders.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    newHeaders.set("Access-Control-Allow-Headers", "Content-Type");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  },
};

export default handler;
