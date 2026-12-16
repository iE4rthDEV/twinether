# M7 — แพ็กแอปเป็น Windows installer

รัน `npm run build:win` แล้วได้ไฟล์ติดตั้งแบบ NSIS (x64) อยู่ที่ `dist/twinether-<version>-setup.exe` ติดตั้งแล้วแอปหา `network-agent.exe` ของมันเองเจอโดยไม่ต้องมี Node หรือ Rust บนเครื่อง ผลตรวจรับอยู่ที่ [ตรวจรับ M7](../acceptance/m7-acceptance-th.md) ส่วน Agent ที่ถูกเรียกมาจาก [M3](m3-walkthrough-th.md) ถึง [M5](m5-walkthrough-th.md)

## Build: Rust ก่อน แล้วค่อย Electron

`build:win` ใน `package.json` ต่อกันเป็นสายเดียว: `build:agent` → `build:helper` → `build` (typecheck + `electron-vite build`) → `electron-builder --win --x64` ส่วน `build:unpack` ทำเหมือนกันแต่ปิดท้ายด้วย `--dir` ได้โฟลเดอร์ `dist/win-unpacked` ไม่ทำ installer เหมาะกับเช็คโครงไฟล์เร็วๆ

`build:agent` เรียก `scripts/rust-runner.mjs network-agent build` ตัว runner ใส่ `~/.cargo/bin` เข้า PATH, ตรวจว่า toolchain เป็น GNU หรือเปล่า (ถ้าใช่จะสร้าง dlltool adapter ให้), แล้วรัน `cargo build --locked --release` ตรงนี้ `--locked` สำคัญ: ถ้า `Cargo.lock` ไม่ตรงกับ `Cargo.toml` ให้ build พังดีกว่าแอบอัปเดต dependency ตอนแพ็ก

## ทำไม Agent เป็น extraResource ไม่ใช่ของใน asar

`electron-builder.yml` ระบุ `extraResources` ก๊อป `network-agent.exe` (และ `metric-helper.exe` กับไฟล์ `.sha256`) ไปไว้ที่ `resources/` ข้างตัวแอปโดยตรง เหตุผลคือ `network-agent.exe` เป็น executable ที่ต้อง `spawn` เป็น process แยก (ดู `Agent` ใน `src/main/agent.ts`) ส่วน asar (ตามหลักการทำงานของ Electron ไม่ได้เขียนไว้ใน repo นี้) เป็นไฟล์ archive ที่ Electron อ่านผ่าน patch ของ `fs` ระบบปฏิบัติการเลยไม่รู้จัก path ข้างใน exe ที่อยู่ใน archive จึงรันไม่ได้ ส่วน `files` ใส่แค่ `out/**/*` กับ `package.json` โฟลเดอร์ `rust/` ไม่ถูกแพ็กเข้าไป

## Dev กับ Packaged หา path ต่างกัน

`src/main/index.ts` เลือกตาม `app.isPackaged`

- Packaged: `join(process.resourcesPath, 'network-agent.exe')`
- Dev: `join(app.getAppPath(), 'rust/network-agent/target/release/network-agent.exe')` เลยต้อง `npm run build:agent` ก่อนรัน `npm run dev`

ได้ path แล้วส่งเข้า `new Agent(executable)` ตัว Agent แค่ `spawn(this.executable, ...)` ไม่ต้องรู้เลยว่าอยู่โหมดไหน การตัดสินใจเรื่อง path จึงอยู่จุดเดียว Helper ก็ใช้รูปแบบเดียวกัน และเฉพาะตอน packaged จะบังคับตรวจ hash (`requireHash: app.isPackaged`) ซึ่ง `scripts/hash-helper.mjs` เป็นคนสร้างไฟล์ `.sha256` ใน `build:helper` (เป็นแค่ตัวกันไฟล์เพี้ยน ไม่ใช่ signature)

## NSIS ทำอะไร

NSIS คือเครื่องมือสร้าง installer ของ Windows ที่ `electron-builder` ใช้ ค่าใน `electron-builder.yml` ตอนนี้:

- `oneClick: false` ให้ผู้ใช้เห็นขั้นตอนติดตั้ง, `allowElevation: true`
- `artifactName: ${name}-${version}-setup.${ext}` ได้ชื่อไฟล์ `twinether-0.1.0-setup.exe`
- สร้าง desktop shortcut เสมอ (`createDesktopShortcut: always`)
- `include: build/installer.nsh` เป็น hook เสริม ตอนนี้มี `customInstall` เขียนรายการ Run ใน HKLM และ `customUnInstall` เรียก `metric-helper.exe` ล้าง Portal DNS ก่อนถอนจริง ถ้าล้างไม่ผ่านจะ `Abort` ไม่ถอนต่อ

## per-user กับ per-machine

ตอน M7 ตัวติดตั้งเป็น **per-user** (ลงที่ `%LOCALAPPDATA%\Programs\twinether`, ไม่ต้องใช้ Admin ตามเอกสารตรวจรับ) แต่ตอนนี้ config เป็น `perMachine: true` เพราะ M9 ต้องให้ Helper อยู่ใน protected path ใต้ Program Files ที่ผู้ใช้ทั่วไปเขียนทับไม่ได้ (ดู [M9 design](../design/m9-design-th.md)) และ hook ของ Portal DNS เขียน `HKLM` ซึ่งต้องมีสิทธิ์ Administrator ถ้าอ่านเอกสาร M7 แล้วเทียบกับ config ปัจจุบันเจอไม่ตรงกัน นี่คือเหตุผล

## ตรวจรับกับตัวที่ติดตั้งจริง

ผลตรวจรับ M7 ทำบนตัวติดตั้ง ไม่ใช่โหมด dev: เปิดแอปด้วย PATH ที่ตัด Node/Rust แล้ว Agent ถูกเรียกจาก `resources\network-agent.exe`, ปิดหน้าต่างแล้วไม่มี process ค้าง, ใช้ `scripts/verify-m6-live.mjs` ชี้ไปที่ตัวติดตั้ง และมี `verify-m7-wifi-drop.mjs`, `verify-m7-ethernet-drop.mjs`, `verify-m7-dns-block.mjs` จำลอง Wi-Fi หลุด, สาย LAN หลุด และ DNS ล่ม พร้อม uninstall แบบ `/S` สิ่งที่ยอมรับเป็นข้อจำกัดคือเครื่องทดสอบยังมี Node/Rust การตัด PATH ไม่เท่า VM สะอาด และไม่ได้ sign ตัวติดตั้ง

## เช็คด้วยตัวเอง

1. `npm run build:unpack` แล้วดู `dist/win-unpacked/resources/` ต้องมี `network-agent.exe` และ `metric-helper.exe` (ไม่มี `rust/`)
2. เปิด `dist/win-unpacked/TwinEther.exe` ปิด Node ออกจาก PATH แล้วดูว่าการ์ดยังขึ้นข้อมูล
3. รัน `npm run dev` โดยยังไม่ build agent ดูว่า error ชี้ path ใน `rust/network-agent/target/release/`
