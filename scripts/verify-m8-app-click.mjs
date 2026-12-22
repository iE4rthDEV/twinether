// Interactive check of the INSTALLED app with real clicks and real UAC prompts.
//   node scripts/verify-m8-app-click.mjs <install dir> decline   (answer the UAC prompt: No)
//   node scripts/verify-m8-app-click.mjs <install dir> accept    (answer UAC: Yes, then Yes)
// It changes a real Interface Metric in `accept` mode and always tries to restore it.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import {
  launchApp,
  openSection,
  requestSwitch,
  restoreButton,
  skipSetup,
  waitForPrimary
} from './ui/live-app.mjs'

const [installDir, mode] = process.argv.slice(2)
if (!installDir || !['decline', 'accept'].includes(mode)) {
  console.error('usage: verify-m8-app-click.mjs <install dir> decline|accept')
  process.exit(2)
}
const exe = path.join(installDir, 'TwinEther.exe')
const helper = path.join(installDir, 'resources', 'metric-helper.exe')
const status = () => JSON.parse(execFileSync(helper, ['status'], { encoding: 'utf8' }))
const winner = (s) => s.interfaces.find((i) => i.guid === s.winnerGuid)?.index
const say = (...a) => console.log(new Date().toLocaleTimeString('en-GB'), ...a)
let failed = false
const check = (label, ok) => {
  say(ok ? 'OK  ' : 'FAIL', label)
  if (!ok) failed = true
}

const { app, page } = await launchApp(exe, { hidden: false })
try {
  await skipSetup(page)
  await openSection(page, 'สลับเส้นทาง')
  const start = status()
  const startWinner = winner(start)
  check('nothing pending before the test', !start.pending.present)
  // ifIndex 2 is Wi-Fi and 15 is Ethernet on this machine; the UI badge must match the real table.
  const startName = startWinner === 2 ? 'Wi-Fi' : 'Ethernet'
  const otherName = startWinner === 2 ? 'Ethernet' : 'Wi-Fi'
  await waitForPrimary(page, startName, 20000)
  check(`UI shows ${startName} as primary, same as the real routing table`, true)

  const askSwitch = () => requestSwitch(page, otherName)

  if (mode === 'decline') {
    say('>>> UAC จะเด้ง: กด No (ปฏิเสธ) <<<')
    await askSwitch()
    const outcome = await Promise.race([
      page
        .getByText('ยกเลิกการขอสิทธิ์ Administrator')
        .waitFor({ timeout: 180000 })
        .then(() => 'cancelled'),
      waitForPrimary(page, otherName, 180000).then(() => 'switched')
    ])
    check(
      'declining UAC shows the friendly cancel message (got: ' + outcome + ')',
      outcome === 'cancelled'
    )
    const after = status()
    check(
      'declining UAC changed nothing (same primary, no pending)',
      winner(after) === startWinner && !after.pending.present
    )
    check(
      'Metrics untouched',
      JSON.stringify(after.interfaces.map((i) => i.effective)) ===
        JSON.stringify(start.interfaces.map((i) => i.effective))
    )
  } else {
    say('>>> UAC จะเด้ง: กด Yes (ตั้งเส้นหลัก) <<<')
    await askSwitch()
    await waitForPrimary(page, otherName, 180000)
    const switched = status()
    check(`UI badge moved to ${otherName}`, true)
    check(
      'real winner changed and a state is pending',
      winner(switched) !== startWinner && switched.pending.present
    )
    check('success message shown', (await page.getByText(/^ตั้งเป็นเส้นหลักแล้ว/).count()) === 1)
    check('restore button shown', (await restoreButton(page).count()) === 1)
    await page.screenshot({
      path: path.join(import.meta.dirname, '../docs/screenshots/m8-installed-switched.png'),
      fullPage: true
    })
    say('>>> UAC จะเด้ง: กด Yes (คืนค่า) <<<')
    await restoreButton(page).click()
    await waitForPrimary(page, startName, 180000)
    const restored = status()
    check(
      'restore returned the original primary and cleared the state',
      winner(restored) === startWinner && !restored.pending.present
    )
    check(
      'Metrics back to the original values',
      JSON.stringify(restored.interfaces.map((i) => i.effective)) ===
        JSON.stringify(start.interfaces.map((i) => i.effective))
    )
    check('restore button gone', (await restoreButton(page).count()) === 0)
  }
} catch (error) {
  failed = true
  say('ERROR', error.message)
} finally {
  const final = status()
  if (final.pending.present)
    say('!!! a switch is still pending; run the restore button in the app or restore.')
  await app.close()
  say(failed ? 'APP CLICK TEST FAIL' : 'APP CLICK TEST PASS')
  process.exit(failed ? 1 : 0)
}
