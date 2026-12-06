# Ship DevOps

A web application for managing a fleet of oil ships. It covers employees, sailing transactions (goods and cash, crew salary, budget, profit), certificates, fees, tax, materials, oil consumption, ship states on a map, a dashboard, and site users with privileges.

It is built with Node.js (Express) and MySQL. The browser side is plain JavaScript and needs no build step.

## 0. Installers

- **Server (Ubuntu/Debian):** run `./installer/make-server-package.sh` to build `dist/ship-devops-server-<version>-linux-x64.tar.gz`. Copy it to the server, unpack it and run `sudo ./install.sh`. The installer:
  - installs MySQL and sets it to listen on port **3315** (local only; `--db-port N` for another port);
  - sets the MySQL root password: a generated one, or the one you pass with `--root-password '…'`;
  - creates the database;
  - installs the app as the `ship-devops` service;
  - prints the address to open.

  See [installer/server/INSTALL.md](installer/server/INSTALL.md).
- **Desktop client (Electron, Windows / Linux / macOS):** a window on the server with a tray icon that alerts on arrived mail and expired certificates; see [installer/client/README.md](installer/client/README.md).
- **Server (Windows) as one Setup.exe, like XAMPP:** run `npm run dist:win` in `installer/server-manager`. It builds `ShipDevOps-Server-Setup-<version>.exe`, which installs MySQL (with `my.ini` and its data folder) and the web server as Windows services, plus a tray control panel to start, stop and restart them and read the logs. See [installer/server-manager/README.md](installer/server-manager/README.md).
- **Server (Windows 10/11, Server 2016+) as a zip:** run `node installer/windows/build-server.js` (Node 18 or newer, on Windows or Linux). It builds `dist/ship-devops-server-<version>-win-x64.zip`, which bundles Node.js 18, MySQL 8.4 (port 3315) and the service wrapper. On the server, unpack it and run **Install.cmd**. See [installer/windows/INSTALL-WINDOWS.md](installer/windows/INSTALL-WINDOWS.md).
- **License:** after installation, the server (`/license.html`) and each desktop client show their **Machine ID** and ask for a **license key**, or offer **Free mode** (a 30-day trial). Keys are made with the **keygen** program; see [installer/keygen/README.md](installer/keygen/README.md). The `--no-free` build option (server package) and `npm run dist:win:nofree` (client) remove Free mode.
- **Web browser:** open the address the installer printed, for example `http://192.168.1.10:3000`.

The steps below are for a manual installation.

## 1. Requirements

- Node.js 18 or newer. All modules load on Node.js 18.20.8 and Node.js 20; the full server has not yet been run against MySQL on Node 18.
- MySQL 8, or MariaDB 10.5 or newer.

## 2. Set up the database

```sql
CREATE DATABASE ship_devops CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ship'@'localhost' IDENTIFIED BY 'a-strong-password';
GRANT ALL PRIVILEGES ON ship_devops.* TO 'ship'@'localhost';
```

The app connects to MySQL on port **3315** (`DB_PORT` in `.env`). Make MySQL listen there, for example in `/etc/mysql/mysql.conf.d/zz-ship-devops.cnf`:

```ini
[mysqld]
port = 3315
bind-address = 127.0.0.1
```

then `sudo systemctl restart mysql`. With a container: `podman run -d --name ship-mysql -p 127.0.0.1:3315:3306 -e MYSQL_ROOT_PASSWORD=… mysql:8`.

The tables are created automatically on the first start (`db/schema.sql`). The first start also adds these starting records, which you can edit later:

- 6 ships;
- a main store;
- settlement, business and subject modes;
- 6 fee types;
- certificate types;
- marine roles;
- the user `admin`.

## 3. Install and start

```bash
cd ship_devops
npm install
cp .env.example .env    # set DB_PASSWORD and ADMIN_PASSWORD
npm start               # http://localhost:3000
```

Log in as `admin` with the `ADMIN_PASSWORD` from `.env`. Change it via 🔑 at the top right.

Uploaded photos and certificate images are stored in `uploads/`, or in the folder set by `UPLOAD_DIR`. Back up this folder together with the database.

When the site runs behind HTTPS, set `COOKIE_SECURE=1`. When it runs behind a reverse proxy, also set `TRUST_PROXY=1`.

## 4. Themes and layout

- Four colour themes: **Light**, **Dark**, **Blue** and **Cobalt**.
- Switch the theme at the top of every page, or on the login page. The choice is saved for your user.
- The menu is a sidebar. The ☰ button collapses it to icons.

## 5. Working with the tables

- Number cells (quantity, price, cash …) show formatted values such as 1,234.50. While you edit one, it shows the plain number and accepts digits, `.` and `-`. Prices are stored with up to 4 decimal places.
- Dates are shown and typed as **yyyy.m.d**, for example 2026.12.6; date and time as yyyy.m.d hh:mm. Typing 2026-12-06, 2026/12/6, 20261206 or 12.6 (this year) also works. Click the calendar at the right of a date field, or press Alt+↓, to pick from a calendar. Excel and Word exports use the same format.
- Buttons show only their name; hover over a button to see its shortcut key.

Every table works like a spreadsheet.

| Key or button | Action |
|---|---|
| **Ctrl+I** or ➕ Add | Add an empty row |
| **Ctrl+D** or 🗑 Delete | Delete the selected rows (stored when you save). Click a row number to select it; Ctrl+click selects more rows. |
| **Ctrl+R** or ⟳ Refresh | Reload the table from the database; asks first if there are unsaved changes. To reload the whole page use F5 (Ctrl+Shift+R in the browser). |
| **Ctrl+S** or 💾 Save | Save all changes to the database |
| **Ctrl+O** or ⬇ xlsx | Export the table (with the current search) to Excel. Some pages also export to docx. |
| **Enter** | Go to the next cell. On the last cell of a row, editing finishes and the row stays selected (outlined). |
| **Enter** again | On a finished row: add a new row below it and edit its first cell. |
| **↑ / ↓**, **F2**, **Esc** | On a finished row: select the row above or below, edit the row again, or leave the table. |
| **Tab** | Go to the next cell. After the last cell of the last row, a new row is added and its first cell is edited. |
| Shift+Tab, ↑, ↓ | Go to the previous cell, or the cell above or below |
| Double-click or **F2** | Open the profile or detail dialog, for example an employee or a certificate |

- New rows are marked `*` and changed rows `✎` until you save.
- Totals of quantity and cash are shown at the bottom of each table.

## 6. Functions

1. **Employees**
   - Profile fields: name, birthday, gender, department, phones, address, region, previous job, job role, marine role, ship, passport data, photo and visible.
   - The profile dialog includes a photo upload.
   - Search by department, name, region, address, job role, phone and other fields.
   - Export the search result to xlsx or docx.
2. **Sailing**
   - The ship buttons at the top select a ship for both tabs; each has a dot in the colour of the ship's state.
   - **Transactions** tab: select a year to see the ship's transactions, each identified by a sailing number. A column chart shows the profit of every sailing transaction of the selected ship and year; click a column to open the transaction. The dashboard shows the same chart for all ships.
   - **Ship state** tab: a card with the selected ship's state, report time, port, position, speed and course, current transaction and route; and "Current position of all ships", a map with every ship at its last reported position (ship icon turned to its course, state colour, name label) and the track of its current transaction, beside a list of state, position and report age. Click a ship on the map or in the list to select it.
   - Open a transaction to see these tabs:
     - *Goods & cash*:
       - fields: name of good, date, unit (default `t`), standard, quantity, price and cash;
       - cash = quantity × price, calculated automatically;
       - in/out, settlement, business and subject are drop-downs filled from Settings.
     - *Crew & salary*:
       - select marines, or use the crew of an older transaction;
       - set the begin and end dates;
       - salary = monthly salary / 30 × days + bonus − deduction.
     - *Budget*: planned income and expense lines.
     - *Profit*: income + fees in − expense − salary − fees out. Budget is compared with actuals for each subject. Export to xlsx.
     - *Enter-port document*: a crew list (IMO FAL Form 5) in Chinese/English or Russian/English, as docx.
   - The *Normal salary by marine role* tab holds the monthly salary for each role.
3. **Settings**, in tabs:
   - *Settlement & business modes*: both tables side by side (ID/code, name, order and note).
   - *Subject modes*.
   - *Ship certificate types* and *Marine certificate types*, each with its showing order.
   - *Departments*: the drop-down used in employee profiles and the employee search. A department still used by an employee cannot be deleted.
   - *Marine roles & salary*.
4. **Certificates**
   - Ship technical specification. "Show order" (first column, or the Up / Down buttons, then Save) sets the order of the ships in every list, button bar, chart and map.
   - Ship certificates and marine certificates: type, name, number, issue and expire date, showing order, and **several images or PDFs per certificate**.
   - Switch with the two icons at the right of the filter bar: list view (table) or grid view (shop-style tiles). A tile shows the cover image (the first image) and the second image on hover, with an image count and an expiry chip.
   - Upload by drag and drop, onto a tile or into the certificate dialog, or by clicking. Several files can be uploaded at once.
   - In the dialog, browse the images, make one the cover, reorder or delete them.
   - Filter marine certificates by ship or sailing transaction.
   - Download the images as a zip, with one folder per certificate type in showing order.
5. **Fees**
   - 6 fee types (Commission, Landing, Port dues, Agency, Pilotage, Other), each with a basic balance and balance date.
   - Fee records: date, type, ship, transaction, in/out, cash and note.
   - A balance overview.
6. **Tax**: tax payments (date, cash) and the planned cash for each year, with paid, planned and remaining amounts.
7. **Materials**
   - *Buy*: into a store or a ship.
   - *Move*: between stores or ships.
   - *Out*: material that leaves the company.
   - *Consume*: from a store to a ship.
   - *Analysis*: for each material between a start and an end date, the previous remain, in, out and current remain, each with quantity and cash (empty when 0), for the whole company or for one store or ship. Movements without a cash amount are valued at the average purchase price. Charts: the 10 most consumed materials, and consumption cash per ship over time (per day for up to 2 months, otherwise per month). Export to xlsx.
   - *Stock*: the remaining quantity in each store or ship.
   - *Stores*: the list of stores.
   - Every page exports to xlsx.
8. **Oil consumption**
   - Log for each ship and sailing: ROB start, received, consumed, ROB end (calculated), running hours and distance.
9. **Ship states**
   - States: landing, sailing to target, sailing to origin, arrived at target and loading, with position, speed, course and port.
   - A map of current positions: each ship is drawn as a ship shape, turned to its course and coloured by its state.
   - The track of each ship during its current transaction is drawn as a line with a dot for every report; the start is marked. Click a ship in the list to zoom to it.
   - A transaction also has a *Track* tab with its own map and list of reports.
   - Click the map to set the position of the selected row.
   - *Save map view* stores your viewport. An admin can also save it as the default for all users.
   - *Edit region*: draw a rectangle on the map, pick a sea (Bohai, Yellow Sea, East China Sea, Sea of Japan, South China Sea, East Asia coast) or type north/south/west/east.
     The map then shows this region only: panning stops at its edges, you cannot zoom out past it, and the area outside is shaded.
     An admin can save the region for all users. The dashboard map uses the same region.
   - The map works without internet. Its base layer draws land and coastline from latitude/longitude coordinates (Natural Earth, public domain): the whole world at 1:50m and Asia / West Pacific at 1:10m from zoom 4. The data is in `public/geo/` (world.json, asia.json, ports.json).
   - Layers button (top right): switch to "OpenStreetMap (internet)" tiles, and show or hide the latitude/longitude grid and the ports. The choice is remembered in the browser.
   - The pointer's latitude and longitude are shown at the bottom left; a scale bar is at the bottom right.
10. **Dashboard**
    - Links to every function.
    - Current transactions with profit, state of ships and a map, profit by ship for the year, cash balances and tax.
    - An **alarm for certificates that expire within one month**. The period can be changed.
11. **Users**
    - Users of the site (admin, active, password reset).
    - View and edit privileges for each module.

## 7. Mail

- Every user has a mailbox, opened from **Mail** in the menu or the envelope button at the top. A red badge shows unread messages.
- Folders: Inbox, Starred, Sent and Trash. Search by subject, text or sender.
- Write to one or more users (To and Cc), attach up to 10 files (25 MB each) by drag and drop, then reply, reply all or forward.
- The sender sees a ✓ next to each recipient who has read the message.
- Attachments are stored in `uploads/.mail` and are only sent to the sender and recipients of the message.
- Mail is internal to this site; it is not sent to outside e-mail addresses.

## 8. Project layout

```
src/server.js         Express app
src/db.js             MySQL pool, schema creation, starting records
src/auth*.js          login, sessions (signed cookie), privileges
src/resources.js      table definitions (columns, filters), used for list/save/export
src/crud.js           generic list and bulk save
src/export.js         xlsx and docx export
src/routes/api.js     generic table API, lookups, uploads, preferences, users
src/routes/ops.js     sailing summary, crew, port document, certificate zip, stock, ship states and tracks, dashboard
src/routes/mail.js    internal mail
db/schema.sql         database tables
public/               pages (HTML), css, js (app.js framework, grid.js spreadsheet grid)
```
