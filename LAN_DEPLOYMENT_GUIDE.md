# Nikaweratiya Cooperative Management System — LAN Deployment Guide

## Architecture Overview
- **1 Main Server PC**: Hosts the centralized Node.js/Express application, SQLite database (`prisma/dev.db`), and centralized file storage (`uploads/`). Accessing via `http://localhost:3000` or `http://127.0.0.1:3000` is automatically recognized as the Main Server and **does not** consume a client computer slot.
- **4 Registered Client Computers** (default limit, configurable in **System Settings → Computer Management → Device Settings**): Connect over the local area network (LAN) using the Main Server's static LAN IP (e.g., `http://192.168.1.100:3000`).
- **Offline Operation**: Zero external internet dependency.

---

## 1. Main Server PC Setup (Windows)

### A. Assign a Static LAN IP
1. Open **Control Panel → Network and Internet → Network Connections**.
2. Right-click your Ethernet/Wi-Fi adapter → **Properties** → **Internet Protocol Version 4 (TCP/IPv4)** → **Properties**.
3. Set a static IP (example):
   - IP address: `192.168.1.100`
   - Subnet mask: `255.255.255.0`
   - Default gateway: `192.168.1.1`

### B. Windows Firewall Rule (Allow Port 3000 on Private/LAN Network)
Run PowerShell as Administrator on the Main Server PC:
```powershell
New-NetFirewallRule -DisplayName "Nikaweratiya Coop ERP (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

### C. Build & Start the Production Server
From `d:\Upwise Digital\COOP`:
```powershell
npm.cmd run build
$env:NODE_ENV="production"
npx.cmd tsx server/index.ts
```

### D. Windows Auto-Start on Boot (Task Scheduler)
1. Open **Task Scheduler** → **Create Task...**
2. **General**: Name it `Nikaweratiya Coop Server`, select **Run whether user is logged on or not**, and check **Run with highest privileges**.
3. **Triggers**: **New...** → Begin the task: **At startup**.
4. **Actions**: **New...** → Action: **Start a program**:
   - Program/script: `powershell.exe`
   - Add arguments: `-NoProfile -ExecutionPolicy Bypass -Command "cd 'd:\Upwise Digital\COOP'; $env:NODE_ENV='production'; npx.cmd tsx server/index.ts"`
5. Save the task.

---

## 2. Client Computer Onboarding (4 Client PCs)
1. On each client PC, open Chrome/Edge and navigate to `http://<MAIN_SERVER_IP>:3000` (e.g., `http://192.168.1.100:3000`).
2. The **Computer Not Registered** screen will appear automatically.
3. Enter the **Computer Name** (e.g., `Counter-PC-01`), **Officer / User Name**, and **Department**, then click **Request Device Authorization**.
4. On the Main Server PC, log in as **Super Admin**, go to **System Settings → Computer Management → Device Requests**, and click **Approve**.
5. The client PC will automatically receive its `httpOnly` cryptographic device credential (`nkw_device`) and unlock the login screen.

---

## 3. Backup, Restore & Server Restart Recovery
- **Database**: `d:\Upwise Digital\COOP\prisma\dev.db`
- **Uploaded Documents**: `d:\Upwise Digital\COOP\uploads\`
- **Backup**: Use **System Settings → Backup & Configuration** or copy `prisma\dev.db` and `uploads\` to an external drive daily.
- **Server Restart Recovery**: If the Main Server PC restarts, Task Scheduler automatically restarts the Node.js server. Registered client computers retain their `nkw_device` cookie and reconnect seamlessly.
