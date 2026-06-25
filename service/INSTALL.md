# Run the server automatically on login (one-time, ~2 minutes)

This is the only terminal interaction the project ever needs. After this, the
server is always running in the background — you only ever click the Figma button.

## 1. Find your Node path

```bash
which node
```

Copy the path it prints (e.g. `/opt/homebrew/bin/node`).

## 2. Edit the plist

Open `com.ronen.iconfont.plist` and confirm:

- the **first** `<string>` under `ProgramArguments` is your Node path from step 1,
- the **second** is the absolute path to `server/index.js`,
- `WorkingDirectory` points at the `server` folder.

(The paths are pre-filled for this project — only the Node path usually needs changing.)

## 3. Install it

```bash
cp "com.ronen.iconfont.plist" ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.ronen.iconfont.plist
```

That's it. The server is now running and will relaunch on every login.

## Useful commands later

```bash
# Stop it
launchctl unload ~/Library/LaunchAgents/com.ronen.iconfont.plist

# Restart after changing .env or code
launchctl unload ~/Library/LaunchAgents/com.ronen.iconfont.plist
launchctl load   ~/Library/LaunchAgents/com.ronen.iconfont.plist

# Check it's alive
curl http://localhost:6543/health

# Read logs if something looks wrong
tail -f /tmp/iconfont.err.log
```
