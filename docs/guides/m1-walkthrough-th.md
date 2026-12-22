# M1 — จากหน้าจอไปถึง Rust Agent

TwinEther เปิด Agent ตอนเริ่มแอป หน้าจอแสดง Starting, Ready หรือ Unavailable และมีปุ่ม Restart

## Electron แบ่งงานยังไง

- `src/main/index.ts` คุมหน้าต่างและอายุของ Agent แอปเรียก `createWindow()` หลัง `app.whenReady()` เพราะ Electron ต้องเตรียมระบบหน้าต่างก่อน
- `src/preload/index.ts` เปิด API เฉพาะสามอย่างให้ React ผ่าน `window.backend` คืออ่านสถานะ ฟังการเปลี่ยนสถานะ และสั่ง Restart
- `src/renderer/src/App.tsx` (UI เดิมที่ tag `ui-v1`) แสดงสถานะจาก Main เมื่อ component ถูกถอดออก React เรียกตัว unsubscribe เพื่อเอา listener เดิมออก

## Rust อ่านคำสั่งยังไง

`rust/network-agent/src/main.rs` ส่ง event `ready` ก่อนเข้า loop แล้วใช้ `BufRead::lines()` อ่านจาก stdin ทีละบรรทัด หนึ่งบรรทัดคือหนึ่งข้อความ JSON หรือ JSONL พอรับ `ping` ก็ใช้ ID เดิมตอบ `pong` ส่วน `shutdown` ส่งคำตอบก่อนออกจาก loop

`send()` รับตัวเขียนผ่าน `&mut` เพื่อยืมสิทธิ์เขียนชั่วคราว Main ยังใช้ stdout ตัวเดิมในรอบถัดไปได้ ฟังก์ชันคืน `io::Result<()>` ถ้าเขียนสำเร็จจะได้ `Ok(())` และ `?` จะคืน error ออกไปทันทีถ้าเขียนพลาด ปิดท้ายด้วย `flush()` เพื่อให้ Electron เห็นข้อมูลทันที ส่วน error จากคำสั่ง JSON เสียส่งไป stderr เพื่อให้ stdout อ่านเป็น JSON ได้ทุกบรรทัด

## ทำไม Main ต้องมี Pending Map

ใน `src/main/agent.ts` ฟังก์ชัน `request()` คืน Promise ทันทีและใช้ ID เก็บทางตอบกลับไว้ใน Map พอ Agent ส่งคำตอบ `receive()` ใช้ ID นั้นหาคู่ เลยจับคู่ได้แม้คำตอบจะมาสลับลำดับ

Node อาจส่งข้อมูลมาครึ่งบรรทัดหรือหลายบรรทัดใน chunk เดียว `readline` ประกอบข้อมูลให้ครบก่อนส่งต่อให้ `JSON.parse()` เมื่อ pipe เขียนช้ากว่าที่ส่งเข้าไป Node เก็บข้อความที่รับแล้วใน buffer และ Main ปฏิเสธ ping ใหม่ชั่วคราวจน buffer ระบายได้

รอ ready สูงสุด 5 วินาที รอคำตอบคำสั่งปกติ 2 วินาที และให้ Agent ปิดตัวเอง 1 วินาทีก่อน force kill ตอน Restart Electron รอ process เดิมปิดก่อนเปิดตัวใหม่

## ลองเอง

1. รัน `npm run build:agent` แล้ว `npm run dev`
2. รอ Ready แล้วจบ process `network-agent.exe` ของ TwinEther ใน Task Manager จะขึ้น Unavailable
3. กด Restart แล้วดูว่ากลับเป็น Ready
4. ปิด TwinEther แล้วเช็กว่า process ของแอปออกไปด้วย

`npm test` เช็ก JSONL, การจับคู่คำตอบ, timeout, crash, backpressure และ shutdown หลังจาก build Agent แล้ว
