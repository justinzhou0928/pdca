import { createServer } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { SignJWT, exportJWK } from "jose";

const PORT = 4444;
const BASE = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = "pdca-e2e";
const CLIENT_SECRET = "e2e-secret";
const USER = {
  sub: "e2e-user",
  email: "e2e@pdca.local",
  name: "E2E 用户",
  roles: ["pdca_user", "pdca_admin"],
};

let nonce = "";

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/** 仅用于 e2e：自动完成授权，验证 Casdoor OIDC 登录与角色映射，不产生真实外部请求。 */
export async function startMockIdp() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = await exportJWK(publicKey);
  jwk.kid = "e2e-key";
  jwk.use = "sig";
  jwk.alg = "RS256";

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, BASE);

    if (url.pathname === "/.well-known/openid-configuration") {
      return json(res, 200, {
        issuer: BASE,
        authorization_endpoint: `${BASE}/authorize`,
        token_endpoint: `${BASE}/token`,
        userinfo_endpoint: `${BASE}/userinfo`,
        jwks_uri: `${BASE}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        scopes_supported: ["openid", "profile", "email"],
      });
    }

    if (url.pathname === "/jwks") return json(res, 200, { keys: [jwk] });

    if (url.pathname === "/authorize") {
      nonce = url.searchParams.get("nonce") ?? "";
      const redirect = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state") ?? "";
      const target = new URL(redirect);
      target.searchParams.set("code", "e2e-code");
      target.searchParams.set("state", state);
      res.writeHead(302, { location: target.toString() });
      return res.end();
    }

    if (url.pathname === "/token" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const params = new URLSearchParams(body);
      if (params.get("code") !== "e2e-code") return json(res, 400, { error: "invalid_grant" });

      const idToken = await new SignJWT({
        nonce,
        email: USER.email,
        email_verified: true,
        name: USER.name,
        sub: USER.sub,
        roles: USER.roles,
      })
        .setProtectedHeader({ alg: "RS256", kid: "e2e-key" })
        .setIssuer(BASE)
        .setAudience(CLIENT_ID)
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(privateKey);

      return json(res, 200, {
        access_token: "e2e-access-token",
        token_type: "Bearer",
        expires_in: 3600,
        id_token: idToken,
      });
    }

    if (url.pathname === "/userinfo") {
      return json(res, 200, {
        sub: USER.sub,
        email: USER.email,
        email_verified: true,
        name: USER.name,
        roles: USER.roles,
      });
    }

    res.writeHead(404);
    res.end("not found");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  return { server, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, baseUrl: BASE };
}