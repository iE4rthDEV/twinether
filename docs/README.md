# เอกสาร TwinEther

เริ่มจาก [Project brief](project-brief-th-v2.md) สำหรับขอบเขตและ roadmap ของโปรเจกต์ แล้วเลือกเอกสารตามงานที่กำลังทำ:

- [Guides](guides/): walkthrough การทำงานและโค้ดของ M1–M10 (ยังไม่มี M11)
- [Acceptance](acceptance/): ผลตรวจรับ M3–M7 และ Portal DNS (M10) พร้อมข้อจำกัดของการทดสอบ
- [Design](design/): UX/UI, M8 Manual Switch, M9 Auto Failover และ Portal DNS (M10)
- [Agent instructions](agents/): การใช้ issue tracker, triage labels และ domain docs
- `screenshots/`: ภาพประกอบในเครื่อง ไม่ commit ตาม `.gitignore`

ไฟล์ `*.local.json` และ `*.local.md` ที่อยู่ใน `docs/` เป็นผลตรวจหรือร่างเฉพาะเครื่อง ไม่ commit และบางไฟล์ถูกสคริปต์อ้างตำแหน่งโดยตรง จึงยังคงอยู่ที่เดิม
