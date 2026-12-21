# Saturday Dynasty for iOS

This Xcode project bundles the football game with Capacitor. The game assets ship with the app and career saves stay in IndexedDB on the device. The iOS deployment target is 16.0.

## Run on your iPhone

1. On a Mac with Xcode 26 or later and Node.js 22 or later, open a terminal in the `mobile` folder.
2. Run `npm ci` and `npm run sync` to copy the game and register the native plugins.
3. Run `npm run open` to open the project in Xcode. In the **App** target, open **Signing & Capabilities** and choose your Apple team. Xcode can provision a personal build with a **Personal Team**.
4. Connect and unlock the iPhone. Enable **Settings → Privacy & Security → Developer Mode** if prompted. Select the iPhone in Xcode and click **Run**.

For TestFlight, use a team in the Apple Developer Program. Register the app in App Store Connect, archive it in Xcode, and upload the signed archive.

## Play and move a save

- Open **Office → Play on the Field** before simulating the scheduled matchup. Choose **Pass** to drop back automatically, then tap **A**, **B**, **X**, **Y**, a receiver on the field, or **Quick Pass**. Choose **Run** to hand off and run upfield. Drag the left stick to steer, or hold **Sprint** and push up to scramble with the quarterback after the drop. On defense, use **Switch** and **Tackle**. Head coaches control both sides. The CPU handles the unit outside a coordinator's assignment.
- After a touchdown, choose **Kick Extra Point** or **Go for Two**. On a two-point try, pick **Run** or **Pass** from the three-yard line.
- The desktop controls are **WASD** or the arrow keys to move, **Shift** to sprint, **1/2/3/4** to pass, **Q** to switch defenders, and **E** to tackle.
- At the final score, tap **Save Result & Advance** to record it in the dynasty. Career games already simulated cannot be replayed. Leaving a match returns to the pregame season state.
- On the website, choose **Career & Saves → Export Backup**. In the iPhone app, choose **Import Backup** and select the JSON file from Files. Use **Export Backup** in the iPhone app to send it back through the share sheet.

Run `npm run sync` after editing the football game. The packager uses the script order in the football index and keeps startup last.
