"use strict";

// End-to-end test of the keybr.com sync, run inside Electron:
//   the real app code (online.cjs) + the real local keybr server (../root)
//   + a fake keybr.com server. Nothing is sent to the real keybr.com.
//
// Run with: npm test   (in the desktop folder, after building ../root)

const { app } = require("electron");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const LOCAL_PORT = 47841;
const ONLINE_PORT = 47851;
const LOCAL = `http://localhost:${LOCAL_PORT}`;
const ONLINE = `http://localhost:${ONLINE_PORT}`;
process.env.KEYBR_ONLINE_URL = ONLINE;

const online = require("../online.cjs");

// Real typing data in the keybr.com download format (1318 valid lessons).
const SAMPLE = fs.readFileSync(
  path.join(
    __dirname,
    "..",
    "..",
    "packages",
    "keybr-result-loader",
    "assets",
    "example1.stats",
  ),
);
const SAMPLE_LESSONS = 1318;

// The first bytes of a PNG are enough to tell a picture by.
const PNG = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  Buffer.from("png picture"),
]);

// --- Fake keybr.com ---------------------------------------------------------

const fake = {
  data: SAMPLE, // What GET /_/sync/data returns.
  signedIn: true,
  uploads: [], // Bodies of POST /_/sync/data.
  failUploads: false,
  settings: { "keyboard.layout": "fr-fr" }, // Returned by GET, replaced by PUT.
  account: { id: "abc123", name: "alice", imageUrl: null }, // Who is signed in.
  picture: PNG, // What GET /picture.png returns.
};

function startFakeOnline() {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      if (!fake.signedIn && req.url.startsWith("/_/")) {
        res.writeHead(403).end();
        return;
      }
      if (req.url === "/_/sync/data" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        res.end(fake.data);
      } else if (req.url === "/_/sync/data" && req.method === "POST") {
        if (fake.failUploads) {
          res.writeHead(500).end();
          return;
        }
        fake.uploads.push(Buffer.concat(chunks));
        res.writeHead(204).end();
      } else if (req.url === "/account") {
        const user = fake.signedIn ? fake.account : { id: null, name: "anon" };
        const data = JSON.stringify({ publicUser: user });
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(`<script>var __PAGE_DATA__ = ${data};</script>`);
      } else if (req.url === "/_/sync/settings" && req.method === "PUT") {
        fake.settings = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        res.writeHead(204).end();
      } else if (req.url === "/_/sync/settings") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(fake.settings));
      } else if (req.url === "/picture.png") {
        res.writeHead(200, { "Content-Type": "image/png" });
        res.end(fake.picture);
      } else if (req.url === "/not-a-picture.png") {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<html>a login page</html>");
      } else {
        res.writeHead(404).end();
      }
    });
  });
  return new Promise((resolve) =>
    server.listen(ONLINE_PORT, () => resolve(server)),
  );
}

// --- Local keybr server (desktop mode) --------------------------------------

function startLocal(dataDir) {
  const child = spawn(
    process.execPath,
    [path.join(__dirname, "..", "..", "root", "index.js")],
    {
      cwd: dataDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        NODE_ENV: "production",
        KEYBR_DESKTOP: "1",
        APP_URL: `${LOCAL}/`,
        COOKIE_DOMAIN: "localhost",
        COOKIE_SECURE: "false",
        DATA_DIR: dataDir,
        DATABASE_CLIENT: "sqlite",
        DATABASE_FILENAME: path.join(dataDir, "database.sqlite"),
        SERVER_PORT: String(LOCAL_PORT),
      },
      stdio: "ignore",
    },
  );
  return child;
}

async function waitFor(url) {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`Timeout waiting for ${url}`);
}

// --- Tests ------------------------------------------------------------------

const yes = async () => true;
const no = async () => false;

const getLocalSettings = async () =>
  (await fetch(`${LOCAL}/_/sync/settings`)).json();
const putLocalSettings = (json) =>
  fetch(`${LOCAL}/_/sync/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(json),
  });

// What the app remembers between settings syncs.
let base = null;

/** The local account as the app's pages show it (in the header). */
const publicUser = async () => {
  const html = await (await fetch(`${LOCAL}/account`)).text();
  const data = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(html)[1];
  return JSON.parse(data).publicUser;
};

const tests = [
  [
    "first sync imports the whole online history",
    async () => {
      const r = await online.syncLessons(LOCAL, null, { confirm: yes });
      assert.deepEqual(r, {
        downloaded: SAMPLE_LESSONS,
        toUpload: 0,
        uploaded: 0,
        uploadCancelled: false,
      });
    },
  ],
  [
    "second sync changes nothing",
    async () => {
      const r = await online.syncLessons(LOCAL, null, { confirm: yes });
      assert.equal(r.downloaded, 0);
      assert.equal(r.toUpload, 0);
      assert.equal(fake.uploads.length, 0);
    },
  ],
  [
    "declining the upload sends nothing",
    async () => {
      fake.data = Buffer.alloc(0); // keybr.com is missing every lesson.
      const r = await online.syncLessons(LOCAL, null, { confirm: no });
      assert.equal(r.toUpload, SAMPLE_LESSONS);
      assert.equal(r.uploadCancelled, true);
      assert.equal(r.uploaded, 0);
      assert.equal(fake.uploads.length, 0);
    },
  ],
  [
    "a failed upload is reported",
    async () => {
      fake.failUploads = true;
      await assert.rejects(
        online.syncLessons(LOCAL, null, { confirm: yes }),
        /HTTP 500/,
      );
      fake.failUploads = false;
      fake.uploads = [];
    },
  ],
  [
    "lessons missing online are uploaded in batches",
    async () => {
      const r = await online.syncLessons(LOCAL, null, { confirm: yes });
      assert.equal(r.uploaded, SAMPLE_LESSONS);
      assert.equal(fake.uploads.length, 3); // 500 + 500 + 318
      for (const body of fake.uploads) {
        assert.ok(body.length > 0 && body.length < 1048576);
      }
    },
  ],
  [
    "after the upload, nothing is left to do",
    async () => {
      fake.data = SAMPLE; // keybr.com has everything again.
      fake.uploads = [];
      const r = await online.syncLessons(LOCAL, null, { confirm: yes });
      assert.equal(r.downloaded, 0);
      assert.equal(r.toUpload, 0);
      assert.equal(fake.uploads.length, 0);
    },
  ],
  [
    "progress is reported from start to end",
    async () => {
      fake.data = Buffer.alloc(0);
      const steps = [];
      await online.syncLessons(LOCAL, null, {
        confirm: yes,
        onProgress: (fraction, text) => steps.push([fraction, text]),
      });
      fake.data = SAMPLE;
      const fractions = steps.map(([f]) => f);
      assert.deepEqual(
        [...fractions].sort((a, b) => a - b),
        fractions,
      );
      assert.equal(fractions[0] > 0, true);
      assert.equal(fractions.at(-1), 1);
      assert.ok(steps.some(([, t]) => /part 3 of 3/.test(t)));
    },
  ],
  [
    "copy settings from keybr.com",
    async () => {
      assert.deepEqual(await online.copySettings(LOCAL), { copied: true });
      const local = await (await fetch(`${LOCAL}/_/sync/settings`)).json();
      assert.equal(local["keyboard.layout"], "fr-fr");
    },
  ],
  [
    "status reports signed-in and signed-out",
    async () => {
      assert.equal((await online.status()).state, "signed-in");
      fake.signedIn = false;
      assert.equal((await online.status()).state, "signed-out");
      await assert.rejects(
        online.syncLessons(LOCAL, null, { confirm: yes }),
        /Not signed in/,
      );
      fake.signedIn = true;
    },
  ],
  [
    "multiplayer connects on the same port as the pages",
    async () => {
      // As the multiplayer page does; there is no proxy to another port.
      const url = `${LOCAL.replace("http:", "ws:")}/_/game/server`;
      const socket = new WebSocket(url);
      await new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = () => reject(new Error("Cannot connect"));
        setTimeout(() => reject(new Error("Connection timed out")), 5000);
      });
      socket.close();
    },
  ],
  [
    "settings: the first sync takes the keybr.com settings and sends the app's",
    async () => {
      fake.settings = {
        "keyboard.layout": "fr-fr",
        "lesson.targetSpeed": 200,
      };
      await putLocalSettings({
        "keyboard.layout": "en-us",
        "lesson.type": "guided",
      });
      const r = await online.syncSettings(LOCAL, { base: null });
      assert.deepEqual(r.pulled, ["keyboard.layout", "lesson.targetSpeed"]);
      assert.deepEqual(r.pushed, ["lesson.type"]);
      assert.deepEqual(r.conflicts, ["keyboard.layout"]);
      // Both sides have the same settings now.
      const both = {
        "keyboard.layout": "fr-fr",
        "lesson.targetSpeed": 200,
        "lesson.type": "guided",
      };
      assert.deepEqual(await getLocalSettings(), both);
      assert.deepEqual(fake.settings, both);
      assert.deepEqual(r.base, both);
      base = r.base;
    },
  ],
  [
    "settings: the next sync has nothing to do",
    async () => {
      assert.deepEqual(await online.syncSettings(LOCAL, { base }), {
        pulled: [],
        pushed: [],
        conflicts: [],
        base,
      });
    },
  ],
  [
    "settings: a change in the app is sent to keybr.com",
    async () => {
      const local = await getLocalSettings();
      local["lesson.targetSpeed"] = 250;
      await putLocalSettings(local);
      const r = await online.syncSettings(LOCAL, { base, pull: false });
      assert.deepEqual(r.pulled, []);
      assert.deepEqual(r.pushed, ["lesson.targetSpeed"]);
      assert.equal(fake.settings["lesson.targetSpeed"], 250);
      base = r.base;
    },
  ],
  [
    "settings: a change on keybr.com waits for a sync that takes it into the app",
    async () => {
      fake.settings["keyboard.layout"] = "de-de";
      // As when the app closes: only the app's changes are sent.
      const r = await online.syncSettings(LOCAL, { base, pull: false });
      assert.deepEqual(r, { pulled: [], pushed: [], conflicts: [], base });
      assert.equal((await getLocalSettings())["keyboard.layout"], "fr-fr");
      // As when the app starts.
      const started = await online.syncSettings(LOCAL, { base: r.base });
      assert.deepEqual(started.pulled, ["keyboard.layout"]);
      assert.equal((await getLocalSettings())["keyboard.layout"], "de-de");
      base = started.base;
    },
  ],
  [
    "settings: the same setting changed on both sides: keybr.com wins",
    async () => {
      const local = await getLocalSettings();
      local["lesson.targetSpeed"] = 300;
      await putLocalSettings(local);
      fake.settings["lesson.targetSpeed"] = 350;
      const r = await online.syncSettings(LOCAL, { base });
      assert.deepEqual(r.conflicts, ["lesson.targetSpeed"]);
      assert.deepEqual(r.pulled, ["lesson.targetSpeed"]);
      assert.equal((await getLocalSettings())["lesson.targetSpeed"], 350);
      base = r.base;
    },
  ],
  [
    "settings: signed out is reported",
    async () => {
      fake.signedIn = false;
      await assert.rejects(
        online.syncSettings(LOCAL, { base }),
        /Not signed in/,
      );
      fake.signedIn = true;
    },
  ],
  [
    "profile: the app shows the keybr.com account, with its picture",
    async () => {
      // The account, as keybr.com shows it.
      const account = await online.checkAccount();
      assert.deepEqual(account, {
        id: "abc123",
        name: "alice",
        imageUrl: null,
      });
      // The first account takes the profile of the app itself: the one with
      // the lessons from the syncs above. Without a picture: the name only.
      assert.deepEqual(await online.useProfile(LOCAL, account), {
        switched: false,
        changed: true,
      });
      const named = await publicUser();
      assert.equal(named.name, "alice");
      assert.equal(named.imageUrl, null);
      // With a picture: the app window gets it from the local server.
      fake.account.imageUrl = `${ONLINE}/picture.png`;
      const withPicture = await online.checkAccount();
      assert.equal(withPicture.imageUrl, `${ONLINE}/picture.png`);
      assert.deepEqual(await online.useProfile(LOCAL, withPicture), {
        switched: false,
        changed: true,
      });
      const alice = await publicUser();
      assert.equal(alice.name, "alice");
      assert.match(
        alice.imageUrl,
        /^\/_\/desktop\/avatar\/[a-z0-9]+\?v=[0-9a-f]{16}$/,
      );
      const image = await fetch(`${LOCAL}${alice.imageUrl}`);
      assert.equal(image.status, 200);
      assert.match(image.headers.get("content-type"), /^image\/png/);
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);
      // The same again: nothing changed.
      assert.deepEqual(await online.useProfile(LOCAL, withPicture), {
        switched: false,
        changed: false,
      });
      assert.deepEqual(await publicUser(), alice);
    },
  ],
  [
    "profile: a picture that cannot be downloaded is kept",
    async () => {
      const before = await publicUser();
      for (const imageUrl of [
        `${ONLINE}/missing.png`, // Gone.
        `${ONLINE}/not-a-picture.png`, // A login page rather than a picture.
        "http://localhost:1/picture.png", // Not from a secure server.
      ]) {
        fake.account.imageUrl = imageUrl;
        assert.deepEqual(
          await online.useProfile(LOCAL, await online.checkAccount()),
          { switched: false, changed: false },
        );
        assert.deepEqual(await publicUser(), before);
      }
    },
  ],
  [
    "each keybr.com account has its own profile, with its own lessons and settings",
    async () => {
      const alice = await publicUser(); // 1318 lessons, a picture, `base`.
      fake.account = { id: "zzz999", name: "bob", imageUrl: null };
      const bob = await online.checkAccount();

      // Another account: a profile of its own.
      assert.deepEqual(await online.useProfile(LOCAL, bob), {
        switched: true,
        changed: true,
      });
      const bobs = await publicUser();
      assert.equal(bobs.name, "bob");
      assert.notEqual(bobs.id, alice.id);
      assert.equal(bobs.imageUrl, null);
      // Nothing of alice's profile is in it, so nothing of hers would go to
      // his keybr.com account.
      fake.data = Buffer.alloc(0);
      const r = await online.syncLessons(LOCAL, null, {
        confirm: yes,
        account: bob,
      });
      assert.deepEqual(r, {
        downloaded: 0,
        toUpload: 0,
        uploaded: 0,
        uploadCancelled: false,
      });
      // His settings have a base of their own: the first sync takes the
      // keybr.com settings, and sends nothing.
      const s = await online.syncSettings(LOCAL, { base: null, account: bob });
      assert.deepEqual(s.pushed, []);
      assert.deepEqual(s.base, fake.settings);

      // Back to alice: her profile, as it was.
      fake.account = { id: "abc123", name: "alice", imageUrl: null };
      fake.account.imageUrl = `${ONLINE}/picture.png`;
      // (A switch is a change: a page that is open shows the previous profile
      // until it is reloaded.)
      assert.deepEqual(
        await online.useProfile(LOCAL, await online.checkAccount()),
        { switched: true, changed: true },
      );
      assert.deepEqual(await publicUser(), alice);
      // Her settings base is still hers: nothing is left to sync.
      assert.deepEqual(await online.syncSettings(LOCAL, { base }), {
        pulled: [],
        pushed: [],
        conflicts: [],
        base,
      });
      // keybr.com has all her lessons still.
      fake.data = SAMPLE;
      const back = await online.syncLessons(LOCAL, null, {
        confirm: yes,
        account: await online.checkAccount(),
      });
      assert.equal(back.downloaded, 0);
      assert.equal(back.toUpload, 0);
    },
  ],
  [
    "an app with one profile for all accounts: the profile is made to belong to the account it was synced with first",
    async () => {
      // That version remembered the account, but on the server the profile was
      // linked to whichever account signed in last.
      const before = await publicUser();
      await online.setOriginalProfile(LOCAL, { id: "abc123", name: "alicia" });
      // The app still shows the same profile, with all its lessons.
      const after = await publicUser();
      assert.equal(after.id, before.id);
      assert.equal(after.name, "alicia");
      fake.data = Buffer.alloc(0);
      const r = await online.syncLessons(LOCAL, null, {
        confirm: no,
        account: await online.checkAccount(),
      });
      assert.equal(r.toUpload, SAMPLE_LESSONS);
      assert.equal(r.uploaded, 0);
      fake.data = SAMPLE;
    },
  ],
];

app.whenReady().then(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "keybr-sync-test-"));
  const fakeServer = await startFakeOnline();
  const local = startLocal(dataDir);
  let failed = 0;
  try {
    await waitFor(`${LOCAL}/`);
    for (const [name, fn] of tests) {
      try {
        await fn();
        console.log(`✔ ${name}`);
      } catch (err) {
        failed++;
        console.log(`✖ ${name}\n  ${err.stack || err}`);
      }
    }
  } finally {
    local.kill();
    fakeServer.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  console.log(`ℹ pass ${tests.length - failed}\nℹ fail ${failed}`);
  app.exit(failed > 0 ? 1 : 0);
});
