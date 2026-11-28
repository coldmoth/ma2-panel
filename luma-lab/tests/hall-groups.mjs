import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = new URL(process.env.LUMA_URL || "http://127.0.0.1:5178");
assert.equal(url.hostname, "127.0.0.1");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const actions = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (ws) =>
    ws.on("framesent", ({ payload }) => {
      const { request_id, config_revision, blackout_epoch, ...action } = JSON.parse(payload);
      if (action.a) actions.push(action);
    }),
  );
  // The stock mock has no imported console groups. Exercise that config shape while
  // still letting the real mock validate and acknowledge the explicit fixture IDs.
  await page.routeWebSocket("**/ws", (client) => {
    const server = client.connectToServer();
    server.onMessage((frame) => {
      const message = JSON.parse(frame);
      if (message.config) {
        message.config.ma2groups = [
          ...(message.config.ma2groups || []),
          { n: 42, name: "Imported heads", ids: [10, 9] },
        ];
      }
      client.send(JSON.stringify(message));
    });
  });
  const settled = (ids) =>
    page.waitForFunction((ids) => {
      const bridge = window.hallGroupsTestBridge;
      return (
        bridge.state.status?.mock === true &&
        bridge.ready() &&
        !bridge.pending.size &&
        !bridge.state.selecting &&
        String(bridge.state.selected) === String(ids)
      );
    }, ids);
  const edit = (action) =>
    page.evaluate(async (action) => {
      const { bridge } = await import("/src/client.mjs");
      return bridge.action(action);
    }, action);
  const strip = page.getByRole("region", { name: "Groups", exact: true });
  const label = "Hall group regression";

  await page.goto(url.href);
  await page.evaluate(async () => {
    window.hallGroupsTestBridge = (await import("/src/client.mjs")).bridge;
  });
  await settled([]);
  await strip.waitFor();

  // Tap local group chip on the custom groups strip -> selects exact fixtures & opens portrait tactile capsule
  await strip.locator('[data-hall-group="heads"]').tap();
  await settled([9, 10, 11, 12, 13, 14]);
  await page.locator(".tactile-capsule").waitFor();
  assert.match(await page.locator(".tactile-capsule .capsule-count").textContent(), /6/);
  assert.deepEqual(actions.splice(0), [{ a: "select_fixtures", ids: [9, 10, 11, 12, 13, 14] }]);

  // Imported MA2 console group chip works directly in the strip
  const deskGroup = strip.locator('[data-hall-group="ma2:42"]');
  assert.match(await deskGroup.getAttribute("title"), /MA2 group.*2 fixtures/i);
  await deskGroup.tap();
  await settled([10, 9]);
  assert.deepEqual(actions.splice(0), [{ a: "select_fixtures", ids: [10, 9] }]);

  // Live group creation, edit, select, empty disable, and deletion reflect immediately in the strip
  await edit({ a: "group_save", label, ids: [9, 10] });
  const group = strip.getByRole("button", { name: label, exact: true });
  await group.waitFor();
  const id = await group.getAttribute("data-hall-group");
  await edit({ a: "group_save", id, label, ids: [10] });
  await group.tap();
  await settled([10]);

  await edit({ a: "group_save", id, label, ids: [] });
  await page.waitForFunction(
    (gid) => document.querySelector(`[data-hall-group="${gid}"]`)?.disabled === true,
    id,
  );
  await settled([]);
  await edit({ a: "group_delete", id });
  await group.waitFor({ state: "detached" });

  // "+ Group" chip opens GroupEditor and isolates shortcuts while open
  const beforeModal = actions.length;
  await strip.locator(".group-chip-add").tap();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.keyboard.press("1");
  await page.keyboard.press("b");
  await page.keyboard.press("b");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  const modalActions = actions.slice(beforeModal).filter((a) => a.a !== "plan_editing");
  assert.deepEqual(modalActions, []);

  assert.deepEqual(
    actions.filter((a) => a.a !== "plan_editing"),
    [
      { a: "group_save", label, ids: [9, 10] },
      { a: "group_save", id, label, ids: [10] },
      { a: "select_fixtures", ids: [10] },
      { a: "group_save", id, label, ids: [] },
      { a: "group_delete", id },
    ],
  );
  assert.deepEqual(errors, []);
  console.log("PASS Hall groups: custom strip, touch, shortcut isolation, exact members, live edits, empty group and deletion");
} finally {
  await browser.close();
}
