// Run against local Vite with synthetic classes only. No backend or administrator credentials needed.
const { chromium } = require("../client/node_modules/playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

async function check(browser, speaking) {
  const root = path.resolve(
    __dirname,
    speaking ? "../speaking/apps/web" : "../client",
  );
  const vite = await import(
    pathToFileURL(path.join(root, "node_modules/vite/dist/node/index.js")).href
  );
  const server = await vite.createServer({
    root,
    server: {
      host: "127.0.0.1",
      port: speaking ? 19466 : 19465,
      strictPort: true,
      open: false,
    },
  });
  await server.listen();
  const url =
    server.resolvedUrls.local[0] +
    (speaking
      ? "teaching?section=students&class=1"
      : "teacher/students?classId=1");
  try {
    for (const admin of [true, false]) {
      const page = await browser.newPage({
        locale: "zh-TW",
        viewport: { width: 1366, height: 850 },
      });
      const role = admin ? "admin" : "teacher";
      const student = {
        id: 2,
        studentId: "001234",
        name: "測試學生",
        email: "test@example.org",
        schoolName: "測試高中",
      };
      const room = {
        id: speaking ? "1" : 1,
        name: "測試班級",
        teacher: { name: "測試老師" },
        members: [{ user: { ...student, id: "2" }, removedAt: null }],
      };
      const user = {
        id: "1",
        name: "測試老師",
        role: speaking ? role.toUpperCase() : role,
        email: "teacher@example.org",
        locale: "zh-TW",
      };
      const posts = [];
      page.setDefaultTimeout(9000);
      page.on("pageerror", (err) => console.error(err.message));
      await page.addInitScript((user) => {
        localStorage.setItem("token", "test");
        localStorage.setItem("teacher", JSON.stringify(user));
      }, user);
      await page.route("**/*", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (!u.pathname.includes("/api/"))
          return u.hostname === "127.0.0.1" ? route.continue() : route.abort();
        const p = u.pathname.split("/api/").pop();
        if (req.method() === "POST" && p !== "auth/refresh")
          posts.push([p, req.postDataJSON()]);
        const json = [
          "auth/student/reset-requests",
          "account-security/requests",
        ].includes(p)
          ? [
              {
                id: speaking ? "3" : 3,
                requestedAt: new Date().toISOString(),
                student: {
                  ...student,id:speaking?"2":2,
                  classes: [{ class: room }],
                  memberships: [{ classroom: room }],
                },
              },
            ]
          : p === "auth/refresh"
            ? { user, accessToken: "test" }
            : p==="teachers"?[user]:p==="classes/1"?{...room,teachers:[]}:p==="students/directory"?{items:[],total:0}:p==="teachers/me"?user
            : p === "classes" || p === "teaching/classes"
              ? [room]
              : p === "students" && req.method() === "GET"
                ? [student]
                : p === "teachers/profile"
                  ? user
                  : {};
        await route.fulfill({
          json,
          headers: {
            "Access-Control-Allow-Origin": new URL(url).origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "*",
          },
        });
      });
      try {
        await page.goto(url);
        const panel = page.locator(".student-manager");
        await panel.waitFor();
        const button = (name, base = panel) =>
          base.getByRole("button", { name, exact: true });
        assert.equal(await button("匯入學生").count(), Number(admin));
        assert.equal(await button("停用帳號").count(), 0);
        await button("更多").click();
        assert.equal(await button("停用帳號").count(), Number(admin));
        await button("更多").click();
        for (const title of ["平台管理", "監控與處理"]) {
          assert.equal(await page.getByRole("link", {name:title,exact:true}).count(),Number(admin),title);
        }
        for (const title of ["班級與學生", "考卷與題庫", "成績與覆核", "學生名單", "密碼重設申請"]) {
          assert.ok(await page.getByRole("link", {name:title,exact:true}).count(),title);
        }
        const dialog = panel.locator("dialog");
        await button("新增學生").click();
        await dialog
          .getByLabel(speaking ? "Email" : "學號")
          .fill(speaking ? "new@example.org" : "00002");
        await dialog.getByLabel("姓名").fill("新同學");
        await dialog.getByLabel("校名").fill("測試高中");
        const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    await dialog.getByLabel("初始密碼").fill(initialPassword);
    await dialog.getByLabel("確認密碼").fill(initialPassword);
        await button("儲存", dialog).click();
        await dialog.waitFor({ state: "hidden" });
        assert.ok(posts.at(-1)[1][speaking ? "password" : "initialPassword"] === initialPassword);
        await button("重設密碼").click();
        await dialog.locator("input").first().fill("sample123");
        assert.ok(await button("儲存", dialog).isDisabled());
        await dialog.locator("input").last().fill("sample123");
        await button("儲存", dialog).click();
        await dialog.waitFor({ state: "hidden" });
        assert.deepEqual(posts.at(-1)[1].studentIds, [speaking ? "2" : 2]);
        await panel.locator("tbody input[type=checkbox]").check();
        await panel.getByRole("button", { name: /批次重設密碼/ }).click();
        await button("取消", dialog).click();
        await panel.locator('input[type="search"]').fill('unmatched');
        assert.equal(await panel.getByRole('button',{name:/批次重設密碼/}).count(),0);
        await panel.locator('input[type="search"]').fill('');
        assert.equal(await panel.locator('tbody input[type=checkbox]').isChecked(),false);
        if (admin) {
          await button("匯入學生").click();
          await dialog.locator("input[type=file]").setInputFiles({
            name: "list.txt",
            mimeType: "text/plain",
            buffer: Buffer.from(
              "高中\t" +
                (speaking ? "a@example.org" : "00001") +
                "\tAmy Chen\r\n",
            ),
          });
          await button("檢視資料", dialog).click();
          await dialog.getByText("Amy Chen").waitFor();
          await dialog.getByRole("button", { name: /確認匯入/ }).click();
          await dialog.waitFor({ state: "hidden" });
          assert.equal(posts.at(-1)[1].students[0].name, "Amy Chen");
          assert.equal(
            posts.at(-1)[1].students[0][speaking ? "email" : "studentId"],
            speaking ? "a@example.org" : "00001",
          );
          await button("匯入學生").click();
          const x = require("../client/node_modules/xlsx");
          const book = x.utils.book_new();
          x.utils.book_append_sheet(
            book,
            x.utils.aoa_to_sheet([
              ["校名", speaking ? "Email" : "學號", "姓名"],
              ["學校", speaking ? "student@example.org" : "00012", "王同學"],
            ]),
            "Students",
          );
          await dialog.locator("input[type=file]").setInputFiles({
            name: "example.xlsx",
            mimeType:
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            buffer: x.write(book, { bookType: "xlsx", type: "buffer" }),
          });
          await dialog.getByText("王同學").waitFor();
          await button("取消", dialog).click();
          await button("匯入學生").click();
          const line =
            "學校 " + (speaking ? "same@example.org" : "00123") + " 王小明";
          await dialog.locator("textarea").fill(line + "\n" + line);
          await button("檢視資料", dialog).click();
          await dialog.getByRole("alert").waitFor();
          await button("取消", dialog).click();
        }
        if (process.env.ROSTER_SCREENSHOTS) {
          fs.mkdirSync(process.env.ROSTER_SCREENSHOTS, { recursive: true });
          await page.screenshot({
            path: path.join(
              process.env.ROSTER_SCREENSHOTS,
              (speaking ? "speaking" : "writing") + "-" + role + ".png",
            ),
          });
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await button("新增學生").click();
        assert.ok(
          await dialog.evaluate(
            (d) => d.getBoundingClientRect().right <= window.innerWidth,
          ),
        );
        await button("取消", dialog).click();
        await page.setViewportSize({ width: 1366, height: 850 });
        await page
          .getByRole("link", { name: "密碼重設申請", exact: true })
          .click();
        await page
          .getByRole("listitem")
          .filter({ hasText: "測試學生" })
          .getByRole("button", { name: "重設密碼" })
          .click();
        const resetPassword = require('node:crypto').randomBytes(18).toString('base64url');
    await page.getByRole("dialog").getByLabel("新密碼", { exact: true }).fill(resetPassword);
    await page.getByRole("dialog").getByLabel("確認密碼", { exact: true }).fill(resetPassword);
    await page.getByRole("dialog").getByRole("button", { name: "重設密碼" })
          .click();
        await page.getByText(/已重設密碼/).waitFor();
        assert.equal(
          posts.at(-1)[0],
          speaking
            ? "account-security/requests/3/resolve"
            : "auth/student/reset-requests/3/resolve",
        );
        await page.getByRole("button", { name: "前往學生管理" }).click();
        await page.locator(".student-workspace select").waitFor();
        console.log(speaking ? "Speaking" : "Writing", role, "OK");
      } catch (e) {
        console.log(
          page.url(),
          (await page.locator("body").innerText()).slice(0, 500),
        );
        throw e;
      } finally {
        await page.close();
      }
    }
  } finally {
    await server.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const speaking of [false, true]) await check(browser, speaking);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
