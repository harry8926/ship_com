# Ship DevOps

A fleet management system for an owner of oil tankers. It covers:

- **People and ships:** employees and ship technical specifications.
- **Sailing transactions:** goods and cash, crew salary, budget and profit.
- **Documents:** ship and marine certificates with images.
- **Money:** fees and tax.
- **Supplies:** materials (stock and analysis) and oil consumption.
- **Ship states:** positions and tracks on an offline sea map.
- **Communication:** internal mail.
- **Overview:** a dashboard, plus site users with privileges.

It is a web application (Node.js + Express + MySQL). It is used from a web browser, or from a desktop client with tray alerts. Installers exist for Ubuntu/Debian and Windows. The Windows installer is one Setup.exe that installs MySQL and the web server as services, with a tray control panel. Servers and clients are activated with a license key or a 30-day Free mode.

**Contents**

1. [Usage](#1-usage): first steps, daily work, tables and keys, every function
2. [Architecture](#2-architecture): components, request flow, data, frontend, security, licensing
3. [Installation](#3-installation): installers and manual setup
4. [Configuration](#4-configuration): `.env` settings
5. [Development](#5-development): scripts, Node 18, adding a table, project layout

---

## 1. Usage

### 1.1 First steps after installation

1. **Activate the server.** Open `http://<server>:3000`. Until the server is activated, every page leads to the **License** page. It shows the server's **Machine ID**. Either:
   - paste the **license key** you received for that ID, or open the `.lic` file; or
   - choose **Free mode**: every function for 30 days, once per server, if your edition offers it.
2. **Log in** as `admin` with the password **`admin`** (unless the installer was given another one). **Change it at once** with 🔑 at the top right. The installer also notes it in the credentials file: `/root/ship-devops-credentials.txt` on Linux, `C:\ProgramData\ShipDevOps\credentials.txt` on Windows. Change it with 🔑 at the top right.
3. **Users** (menu → Users): create a user for each person. Give each user *view* and/or *edit* rights per module, or make them administrators. With a server license that limits users, only that many users can be active.
4. **Settings:** check the drop-down lists:
   - settlement, business and subject modes;
   - ship and marine certificate types;
   - ship specification items (GT, LOA, main engine …; add your own);
   - departments;
   - normal salary by marine role.
5. **Certificates → Ship technical specification:** enter your ships, in the table or with **Edit ship…** (double-click a row). The **Show order** column (or Up / Down, then Save) sets the order of ships everywhere.
6. **Employees:** enter the crew and office staff with their department, marine role and ship.
7. **Desktop clients** (optional):
   1. Install the client on each PC.
   2. Activate it with its own key or Free mode.
   3. Enter the server address.

### 1.2 Daily work

| Task | Where |
|---|---|
| Start a voyage | **Sailing** → choose the ship and year → add a transaction (sailing number, dates, origin, destination). Double-click it to fill in goods and cash, crew, budget. |
| Pay the crew | Transaction → *Crew & salary*: add marines or copy the crew of an older sailing. Salary = monthly / 30 × days + bonus − deduction. |
| See the profit | Transaction → *Profit*. The *Transactions* tab and the dashboard show profit charts. |
| Report a ship's position | **Ship states** → add a row (time, state, position, speed, course, port), or click the map to set the position. |
| Watch the fleet | **Sailing → Ship state** tab or **Ship states**: last positions and the track of the current voyage. The dashboard lists the last state of every ship. |
| Keep certificates up to date | **Certificates**: drag images onto a tile. The dashboard and the desktop client warn about certificates that are expired or expire within 30 days. |
| Buy and consume materials | **Materials**: *Buy*, *Move*, *Out*, *Consume*. *Analysis* shows previous remain, in, out and current remain (quantity and cash) and charts. |
| Record fees and tax | **Fees** and **Tax**. |
| Send a message | **Mail** (envelope at the top). |
| Back up the data | **Backup** (administrators): download a zip of the database and the uploaded files, or keep it on the server. Restore from the same page. |
| Export | Every table: **Ctrl+O** (xlsx). Some pages also export docx. A transaction makes the port-entry documents for China or Russia (docx or xlsx). |

### 1.3 Working with the tables

Every table works like a spreadsheet. Changes are stored when you click **Save** (Ctrl+S). New rows are marked `*` and changed rows `✎` until then. Totals of quantity and cash are shown at the bottom.

- **Numbers** show as 1,234.50. While you edit one, it shows the plain number. Prices keep up to 4 decimal places.
- **Dates** are shown and typed as **yyyy.m.d** (2026.12.6), and date-times as yyyy.m.d hh:mm.
  - These also work: 2026-12-06, 2026/12/6, 20261206, and 12.6 (this year).
  - The calendar icon, or Alt+↓, opens a picker.
  - Exports use the same format.
- **Shortcut keys:** buttons show only their name; hover over a button to see its key.

| Key or button | Action |
|---|---|
| **Ctrl+I** or ➕ Add | Add an empty row |
| **Ctrl+D** or 🗑 Delete | Delete the selected rows (stored when you save). Click a row number to select it; Ctrl+click selects more. |
| **Ctrl+R** or ⟳ | Reload the table from the database (asks first if there are unsaved changes). F5 reloads the whole page. |
| **Ctrl+S** or 💾 Save | Save all changes |
| **Ctrl+O** or ⬇ xlsx | Export the table (with the current search) |
| **Enter** | Next cell. On the last cell of a row, editing finishes and the row stays selected (outlined). |
| **Enter** again | Edit the first cell of the next existing row, or add a row at the end |
| **↑ / ↓**, **F2**, **Esc** | On a finished row: select the row above or below, edit the row again, or leave the table |
| **Tab** / Shift+Tab | Next / previous cell. After the last cell of the last row, a new row is added. |
| ↑ / ↓ while editing | The cell above or below |
| Double-click or **F2** | Open the detail dialog (employee profile, certificate, transaction) |

### 1.4 Functions

1. **Dashboard**
   - A greeting, key figures, and the certificate alarm (expired, or expiring within 30 days).
   - Profit by ship, profit by sailing transaction, a ship-state donut, current transactions, cash balances and tax.
   - The fleet list: the last state and port of every ship.
2. **Mail**
   - Internal mail between the site's users: Inbox, Starred, Sent and Trash, with search.
   - **To** (main recipients) and **Cc** (copy, for information): type part of a full name or user name and pick the user from the list (↓ ↑ Enter, or click; ↓ in an empty field lists everybody). Up to 10 attachments of 25 MB each (drag and drop), reply, reply all and forward. A ✓ shows who has read a message.
   - Attachments are only sent to the sender and the recipients. Mail is not sent to outside addresses.
   - **Calendar**: the schedule (meetings, maintenance, inspections, crew changes, holidays) in a month view or a list. Click a day to add an event, click an event to edit or delete it. Events can belong to a ship; the ship drop-down filters them. Sailing transactions of the month are shown dashed (click to open). Needs the *Calendar* privilege.
     - Public events appear on every dashboard. Private events appear only for their creator. In the event editor, choose a one-time, daily, weekly, monthly or yearly event and an optional in-app reminder.
     - Editing a repeating event updates the series. Monthly and yearly events use the last valid day when the original day is unavailable.
3. **Sailing**
   - The **Ship** drop-down (All ships, Ship 1, Ship 2, …; each with its last state) selects the ship for both tabs.
   - **Transactions**: the transactions of the selected ship (or all ships) and year, and the profit chart; click a column to open that transaction. The **Ship** column sets or changes the ship of a transaction.
   - **Ship state**: the selected ship's state card (not shown for All ships), and a map and list with the **current position of all ships** and the tracks of their current transactions.
   - A transaction opens into tabs:
     - *Goods & cash*: good, date, unit, standard, quantity, price, cash = quantity × price, in/out, settlement, business, subject.
     - *Crew & salary*.
     - *Budget*.
     - *Profit*: income + fees in − expense − salary − fees out; budget compared with actual; xlsx export.
     - *Track*: map and list of the transaction's position reports.
     - *Port-entry documents*: the forms a ship needs to enter a port in **China** or **Russia**, filled from the transaction.
       - China (Chinese + English): MSA entry application (国际航行船舶进口岸申请书), General Declaration (FAL 1), Cargo Declaration (FAL 2), Ship's Stores Declaration (FAL 3), Crew's Effects Declaration (FAL 4), Crew List (FAL 5).
       - Russia (Russian + English): IMO FAL forms 1–5 (Генеральная декларация, Декларация о грузе, о судовых запасах, о личных вещах экипажа, Судовая роль).
       - Data: ship particulars (Certificates → Ship technical specification), crew and their passport / seaman's book data (Crew & salary, Employees), cargo (Goods & cash rows with direction *in*), ship's stores (material stock on board). Port, ETA/ETD, berth, agent, master and the other fields are typed on the tab; they are remembered per transaction.
       - Tick the documents and choose **Word** (one .docx per form; several come as a .zip) or **Excel** (one .xlsx, a sheet per form).
       - *Add blank reference forms* adds the official examples from `docs/port-entry-examples` (Jiangsu/Shandong MSA forms, the Russian FAL forms, Maritime Declaration of Health, waste notification, dangerous goods manifest) to the zip.
       - *Check before sending* lists missing data, e.g. crew without a passport number or gender.
   - The *Normal salary by marine role* tab holds the monthly salary for each role.
4. **Ship states**
   - In **Ship state log**, edit **Date** and **Time** separately, then choose **Save**. The most recent report appears first.
   - Filter by ship, transaction, or an inclusive date range. Transaction filtering uses the ship and start date from the sailing record. For finished transactions, it includes the entire end date. Reports without coordinates also appear in the log.
   - Choose 10, 25, 50, or 100 rows per page, or select **Custom**, enter a positive whole number and click **Apply**. **Previous** and **Next** move between pages. The XLSX export includes all saved reports matching the filters.
   - States: landing, sailing to target, sailing to origin, arrived at target and loading. Each report has position, speed, course and port.
   - Choose a marker color under **Settings → Ship colors**. The status dot still shows the ship's state.
     - **Ship icon** (toolbar): *Ship shape* (turned to the course), *Map pin* (the point of the pin is the position) or *Direction arrow* (turned to the course; a dot when there is no course).
     - The choice is kept in the browser and used by every map (Ship states, Sailing, transaction Track). The label shows the course in degrees.
   - **Region:** *Edit region* limits the map to a sea area. Draw a rectangle, choose a preset (Bohai, Yellow Sea, East China Sea, Sea of Japan, South China Sea, East Asia coast) or type N/S/W/E. An admin can save it for all users.
   - **Offline base map:** land and coastline are drawn from Natural Earth coordinates (public domain), so the map needs no internet.
   - **Layers:** a latitude/longitude grid, ports, and optional OpenStreetMap tiles. The pointer's coordinates show at the bottom left.
5. **Oil**
   - ROB start, received, consumed and ROB end per ship and sailing, with running hours and distance.
6. **Materials**
   - Under **Tickets**, choose a month and select a ticket by number and date. **New** (Ctrl+N) shows the highest number for that month and suggests the next one. Confirm to create the ticket.
   - Enter the units, business type and note. Add goods and save the ticket with **Save** (Ctrl+S). Changing the date to another month moves the ticket there when saved. Ticket numbers must be unique within each month.
   - **Print** (Ctrl+P) and **XLSX** include current edits and totals for quantity and cash. Tickets are independent documents and have no effect on stock or wallet balances.
   - *Buy*, *Move*, *Out* and *Consume* between stores and ships.
   - Set exchange rates under **Daily currency** as USD per unit of foreign currency. Buy, Out and Move use the rate for the movement date and preserve it when saved. Existing movements default to USD.
   - In **Wallet**, post one USD payment per saved movement. In receives money for an Out row. Out pays for a Buy row. Post zero to record an unpaid balance. Posting adds the client to the list and locks the linked movement.
   - The wallet shows the difference between the movement total and payment, cumulative cash, amounts owed to us and amounts we owe. Client charts and the table use the selected interval.
   - *Analysis* shows quantities and USD values for previous stock, incoming goods, outgoing goods and remaining stock.
   - Charts: the 10 most consumed materials, and consumption cash per ship over time.
   - *Stock* and *Stores*.
   - Typing a material name (and the *Name of good* of a sailing transaction) shows the 5 most similar goods of the catalogue, found by name, standard or price, with their standard, unit and price. ↓ ↑ and Enter, or a click, fills name, standard, unit and price; cash is recalculated.
   - **Goods & categories** (own menu entry and privilege): the goods catalogue and its categories. Goods typed in stock movements and sailing transactions are added automatically, uncategorised. Classify them in the Category column or with *Move to* for selected rows.
7. **Employees**
   - Choose 10, 25, 50, or 100 rows per page, or select **Custom** and apply a positive whole number. Search and Clear return to page one. Excel and Word exports include all matching employees across pages.
   - Profile with photo, department (from Settings), job and marine role, ship, passport data and other fields.
   - Search by any field; export to xlsx or docx.
8. **Certificates**
   - Ship technical specification, with the show order.
     - The table has the identity columns (name, IMO, call sign, MMSI, flag, port of registry) and one column per **specification item**. Edit the cells and Save.
     - **Edit ship…** (or double-click a row) opens the whole specification of one ship in a dialog, grouped as in Settings, with units.
     - The items come from **Settings → Specification items**; a new item appears as a new column at once.
     - The values of a ship are stored as JSON text in `ships.specs`, keyed by the item abbreviation, e.g. `{"GT":29500,"LOA":183.2,"ME":"MAN B&W"}`. Numbers are stored as numbers, empty values are left out.
     - The xlsx/docx export has one column per item.
   - Ship and marine certificates, with several images or PDFs each. Switch between **list** and **grid** view with the two icons.
   - The grid shows shop-style tiles: the cover image, the second image on hover, an image count and an expiry chip.
   - Upload by drag and drop.
   - Download a zip of the images, with one folder per type in showing order.
9. **Fees**
   - Fee types with a basic balance, fee records (in/out per ship and transaction), and balances.
10. **Tax**
    - Payments and a yearly plan, with paid and remaining amounts.
11. **Settings**
    - **Ports** lets you add, edit and delete map markers. Enter longitude and latitude in decimal degrees, save, then reload any open maps. The server imports `public/geo/ports.json` once and stores subsequent edits in the database.
    - **Fonts** previews the font family and size for your account. Choose **Save** to keep the selection or **Reset** then **Save** to restore the defaults.
    - Settlement & business modes, subject modes, ship and marine certificate types, departments, and marine roles & salary.
    - **Specification items** of the ship technical specification: abbreviation, name, unit, type (text / number / date), group, order.
      - The abbreviation is the key of the stored values: letters, digits, `_` and `-`, unique (upper case).
      - Renaming an abbreviation renames it in every ship. An item that still has values cannot be deleted.
      - GT, NT, DWT, LOA, B, SPEED, BUILT, TYPE, OWNER, NAME_CN and AIR_DRAFT are printed on the port-entry documents: their name and unit can change, not their abbreviation.
12. **Users** (administrators)
    - Users, active / admin, password reset, and view/edit privileges per module.
    - Choose **Male** or **Female** for a user, or upload a photo after saving the account. Existing profile pictures update immediately. Switching to an avatar keeps the photo available until you replace or remove it.
    - Every signed-in user can click their own picture at the bottom of the navigation menu to change it.
    - **Backup** and **License** pages in the menu.
13. **Backup** (administrators)
    - **Download backup** or **Save on server**: one zip with the database (every table, as SQL) and the uploaded files (photos, certificate images, mail attachments).
    - **Backups on the server**: download, see what is in one, restore or delete.
    - **Restore**, from a backup on the server or from a zip you choose. It replaces the database and every uploaded file. By default a backup of the current data is saved first.
    - A restore keeps this server's license and logins. While it runs, nobody can work in Ship DevOps (a minute or more).
    - A backup of an older version is updated to the current tables after the restore.

Every user can choose one of four themes (Light, Dark, Blue, Cobalt) from the theme menu at the top of each page; the choice is stored with the user. The ☰ button collapses the sidebar.

### 1.5 Desktop client

The desktop client is a window on the server, for Windows, Linux and macOS (see [installer/client/README.md](installer/client/README.md)).

- **Start:** on first start it shows its Machine ID and asks for a client license key, or offers Free mode. It then asks for the server address.
- **Tray icon:** a red dot appears for unread mail or expired certificates. Pop-ups announce **Arrived mail** and the **Expired certificate alarm**.
- **Closing** the window keeps the client in the tray. Right-click the tray icon → Quit to end it.

### 1.6 Server control panel (Windows Setup)

The Windows Setup.exe adds the **Ship DevOps Server** control panel with a tray icon (see [installer/server-manager/README.md](installer/server-manager/README.md)).

- **Tray icon:** green when both services run, orange when one runs, red when both are stopped.
- **Panel:** start, stop and restart the MySQL and web server services, read their logs, and open the site and the license page.

---

## 2. Architecture

### 2.1 Components

```
 ┌───────────────┐   ┌──────────────────────┐   ┌───────────────────────────┐
 │ Web browser   │   │ Desktop client       │   │ Keygen (Electron / CLI)   │
 │ (any OS)      │   │ (Electron, tray)     │   │ signs license keys with   │
 └──────┬────────┘   │ licence: client key  │   │ the Ed25519 private key   │
        │            └─────────┬────────────┘   └────────────┬──────────────┘
        │  HTTP(S), cookie     │ HTTP, same pages            │ key text / .lic file
        ▼                      ▼                             ▼
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ Web server  (Node.js 18+, Express)              service: ShipDevOps       │
 │  public/  static pages + JS (no build)          /api/*  JSON API          │
 │  licence gate → auth → resource engine / special routes / mail / export   │
 └───────────────┬──────────────────────────────────────────┬───────────────┘
                 │ mysql2 pool (127.0.0.1:3315)             │ files
                 ▼                                          ▼
 ┌──────────────────────────────────┐        ┌──────────────────────────────┐
 │ MySQL 8.4 / MariaDB              │        │ UPLOAD_DIR                   │
 │ service: ShipDevOpsMySQL / mysql │        │  photos, certificate images, │
 └──────────────────────────────────┘        │  .mail/ attachments          │
                                             └──────────────────────────────┘
 Windows only: Server control panel (Electron tray) ──sc.exe──▶ both services
```

- **Web server:** a single Node.js process serves the pages, the API and the uploaded files. It has no build step and no native modules, so the same files run on Linux and Windows.
- **Database:** MySQL 8 (or MariaDB 10.5+) on port **3315**, local only. The schema is created and migrated at start-up.
- **Files:** photos, certificate images and mail attachments live in `UPLOAD_DIR`, outside the database.
- **Desktop client:** an Electron shell around the same web pages. Its main process adds the license screen, the tray icon and the alerts (it polls `GET /api/notify`).
- **Keygen:** a separate Windows program (and a command line tool) that only the vendor has. It holds the private signing key.
- **Server control panel:** part of the Windows Setup. It talks to the two Windows services through `sc.exe`; it does not talk to the web server.

### 2.2 Request flow (`src/server.js`)

1. **Security headers:** `nosniff`, `SAMEORIGIN` and `same-origin` referrer.
2. **License API** (`/api/license`, `/api/license/trial`) and the license page: always reachable.
3. **License gate** (`src/auth/license.js`): without a valid key or running Free mode, pages redirect to `/license.html` and the API answers **402**.
4. **Login** (`/api/auth/*`, `/login.html`): public.
5. **Authentication** (`src/auth/index.js`): checks the signed session cookie and loads the user and their privileges. Otherwise the API answers 401 and pages redirect to the login page.
6. **Static files:** `/vendor/leaflet`, `/uploads` and `public/`.
7. **API routers:**
   - `src/routes/index.js` mounts the feature routers under `/api`, including tables, sailing, materials, dashboard and mail.
   - `src/backup/index.js` handles backup and restore requests.
8. **Error handler:** JSON `{ error }`. Server errors are logged.

Each API route checks the module privilege with `need(module, edit)`.

### 2.3 Resource engine: most tables need no route code

Each module in `src/resources/` describes a group of editable tables.

- the database table and the module (for privileges);
- the columns, with type, header, width and references to other tables;
- the default order, required fields and search filters;
- extra joins and selects, export formats, and hooks such as `afterSave`.

`src/resources/crud.js` turns that into two operations: **list**, with filters, labels for referenced rows and paging, and **bulk save**, which inserts, updates and deletes in one transaction and checks each value by its type.

`src/routes/tables.js` exposes every resource the same way:

| Endpoint | Purpose |
|---|---|
| `GET /api/r/:name?filters…` | list rows |
| `PUT /api/r/:name` `{rows, deleted, parent}` | save changes from a grid |
| `GET /api/r/:name/export?fmt=xlsx\|docx` | export the current search (`src/export/`) |
| `GET /api/lookups` | drop-down lists (ships, roles, modes, types, employees, …) |

On the page, `TablePanel` (`public/js/grid/table-panel.js`) shows such a resource as an editable spreadsheet with toolbar, keys, totals and export, so a typical page is a few column definitions.

### 2.4 Special routes

| Area | Endpoints |
|---|---|
| Sailing | `/sailing/years`, `/sailing/profits`, `/sailing/:id`, `/sailing/:id/summary[/export]`, `/sailing/:id/crew/add`, `/sailing/:id/crew/copy`, `/sailing/:id/port-doc` (docx) |
| Ships | `/ships/latest` (last state per ship), `/ships/tracks` (points of the current transaction) |
| Certificates | `/cert-images/:kind/:id` (list, upload, reorder, delete), `/certs/zip` |
| Material tickets | `/materials/tickets?month=YYYY-MM`, `/materials/tickets/:id`, `POST /materials/tickets/xlsx` |
| Materials | `/materials/stock`, `/materials/analysis` (also xlsx) |
| Goods | `/goods/search?q=&limit=5` (suggestions; needs Goods, Materials or Sailing view), `/r/goods`, `/r/goods_categories` |
| Dashboard | `/dashboard` (sections only for the modules the user may see), `/notify` (unread mail and certificate alarms for the desktop tray) |
| Mail | `/mail`, `/mail/:id`, `/mail/counts`, `/mail/contacts`, `/mail/att/:id` |
| Users & me | `/users`, `/me`, `/me/password`, `/prefs/:k` (theme, map view, map region) |
| Photos | `/photo/:kind/:id` (`kind` = `employees` or `users`) |
| Calendar | `/r/calendar_events` (generic table, filters `from`, `to`, `ship_id`, `kind`, `q`) |
| License | `/license`, `/license/trial` |
| Backup (administrators) | `/backup/download`, `/backup/save`, `/backup/list`, `/backup/status`, `/backup/file/:name` (download, `/info`, `/restore`, delete), `/backup/restore` (upload a zip) |

### 2.5 Data

`db/schema.sql` holds the tables. At start-up, `src/db/index.js` creates any missing tables, runs migrations (for example the price decimals and the department link), and seeds the starting data.
When an existing database is upgraded to the JSON specification, the migration adds `ships.specs`, copies the values of the old columns (`gross_tonnage`, `loa`, `main_engine` …) into it once, and leaves the old columns in place, unused.

| Group | Tables |
|---|---|
| Access | `users`, `privileges`, `app_settings` (per-user preferences; `user_id = 0`: session secret, license key, Free mode start) |
| Master data | `ships`, `locations` (stores and ships), `employees`, `departments`, `marine_roles`, `settlement_modes`, `business_modes`, `subject_modes`, `fee_types`, `cert_types` |
| Sailing | `transactions`, `transaction_items` (goods & cash), `transaction_crew`, `transaction_budget` |
| Documents | `ship_certs`, `marine_certs`, `cert_images` |
| Money | `fees`, `tax_payments`, `tax_plans` |
| Supplies | `material_moves`, `oil_consumption` |
| Positions | `ship_states` |
| Mail | `mail_messages`, `mail_recipients`, `mail_attachments` |
| Calendar | `calendar_events` |
| Goods | `goods`, `goods_categories` (filled from `material_moves` and `transaction_items` once at start-up, then on every save) |

- **Money values:** quantities and cash are `DECIMAL`; prices are `DECIMAL(18,4)`.
- **Dates:** stored as ISO (`yyyy-mm-dd`); only the screen and the exports use yyyy.m.d.

### 2.6 Frontend (`public/`)

Each HTML page loads a native module from `public/js/<feature>/index.js`. The dashboard uses `dashboard/index.js`. Login and license use the public scripts in `auth/`. No build step is required.

Start with a feature’s `index.js` to see how its views and actions fit together. For example, `materials/index.js` connects the filters and tabs to `movements.js`, `stock.js`, `stock-picker.js`, `analysis.js` and `wallet.js`.

| Folder under `public/js/` | Responsibility |
| --- | --- |
| `core/` | The app shell, API requests, dialogs, dates and utilities. The HTML head loads `constants.js` and `theme.js` before the page paints. |
| `grid/` | `grid.js` manages rows and selection. `table-panel.js` manages the toolbar, loading, saving and exports. Cells, events, shortcuts and suggestions have their own files. |
| `charts/` | SVG charts, scales, tooltips and legends. |
| `maps/` | Fleet markers, tracks, region limits and the offline base map built from `public/geo/*.json`. Map pages load Leaflet from `/vendor/leaflet`. |

Theme colors are CSS variables in `public/assets/css/app.css`.

### 2.7 Security

- **Passwords:** hashed with **scrypt** and a random salt (`src/auth/credentials.js`).
- **Sessions:** HMAC-signed cookies, `HttpOnly` and `SameSite=Lax`, valid for 12 h. They also get `Secure` with `COOKIE_SECURE=1`. The secret is generated once and kept in `app_settings`, or set with `SESSION_SECRET`.
- **Login:** after 10 failed attempts from one IP, logins from it are refused for 15 minutes.
- **Privileges:** *view* and *edit* per module, checked on the server for every API call. Administrators have every privilege.
- **Uploaded files:**
  - get names chosen by the server;
  - employee photos must be images, and certificate files must be images or PDFs;
  - mail attachments get random names in a dot-folder that the static file server never serves; they are only sent to the sender and the recipients.
- **Installers:**
  - MySQL listens on 127.0.0.1 only.
  - The settings and credentials files can be read by root or administrators only.
  - Generated passwords are random.

### 2.8 Licensing (`license/`, `src/auth/license.js`, keygen)

- **Key format:** `SDV1-<payload>.<signature>`. The payload holds the product (server or client), the customer, the Machine ID or `*`, the expiry, the maximum users and the issue date. It is signed with **Ed25519**.
- **Who holds which key:** the keygen keeps the private key; the server and the client contain only `license/public-key.js`.
- **Machine ID:** a hash of the operating system's machine identifier (Windows `MachineGuid`, Linux `/etc/machine-id`, macOS `IOPlatformUUID`), shown as `XXXX-XXXX-XXXX-XXXX-XXXX`.
- **Free mode:** `license/edition.js` decides whether it is offered and for how many days (30). The build scripts can turn it off (`--no-free`, `dist:win:nofree`). The server stores the start date in `app_settings`; the client stores it in its config file.
- **Checks:** the server checks at start, every hour and when a key is entered; the client checks at start and every hour. The server also enforces the user limit when users are saved.
- **Limits:** the checks run in JavaScript. They stop normal copying, not a determined attacker with administrator rights.

### 2.9 Deployment shapes

| Shape | Contents | Services |
|---|---|---|
| Linux package (`make-server-package.sh` → `install.sh`) | app, `node_modules` and a Node runtime; MySQL from apt | systemd: `ship-devops`, `mysql` |
| Windows x86 or x64 ZIP (`npm run build:win` → `Install.cmd`) | app, Node 18.20.8, MySQL 5.5.62, WinSW, VC++ runtime | `ShipDevOps`, `ShipDevOpsMySQL` |
| Windows Setup.exe (`server-manager`) | the same as the zip, plus the tray control panel, as an NSIS installer | the same, and the panel starts with Windows |
| Manual | `npm start` with your own MySQL | — |

---

## 3. Installation

### 3.1 Installers (recommended)

From a source checkout, run `npm run deps:install` at the repository root before building the installers.
The installer scripts launch Electron Builder directly from the shared dependencies in `node_repo/electron`.

- **Ubuntu / Debian:**
  1. Build the package: `./installer/make-server-package.sh`. It creates `dist/ship-devops-server-<version>-linux-x64.tar.gz`.
  2. On the server, unpack it and run `sudo ./install.sh`. Add `--root-password '…'` for your own MySQL root password; without it one is generated.

  The installer installs MySQL on port 3315 and the systemd service `ship-devops`. See [installer/server/INSTALL.md](installer/server/INSTALL.md).
- **Windows, Setup.exe:** run `npm run dist:win` in `installer/server-manager`. See [installer/server-manager/README.md](installer/server-manager/README.md).
- **Windows, zip:** run `npm run build:win` to build both architectures, then run **Install.cmd** from the appropriate ZIP on the server. See [installer/windows/INSTALL-WINDOWS.md](installer/windows/INSTALL-WINDOWS.md).
- **Desktop client:** run `npm run dist:win` (or `dist:linux`, `dist:mac`) in `installer/client`. See [installer/client/README.md](installer/client/README.md).
- **Keygen:** run `npm run dist:win` in `installer/keygen` (portable exe), or use `node installer/keygen/cli.js`. See [installer/keygen/README.md](installer/keygen/README.md).

For a single Windows architecture, use `npm run build:win:x86` or `npm run build:win:x64` from the repository root for the server ZIP. For EXEs, use `npm run dist:win:x86` or `npm run dist:win:x64` in the relevant installer project.

Every installer prints the address to open, for example `http://192.168.1.10:3000`. Activate the server there.

### 3.2 Manual installation

Requirements:

- Node.js 18 or newer. All modules load on Node.js 18.20.8 and Node.js 20; the full server has not yet been run against MySQL on Node 18.
- MySQL 8, or MariaDB 10.5 or newer, listening on port 3315 (or set `DB_PORT`).

```sql
CREATE DATABASE ship_devops CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ship'@'localhost' IDENTIFIED BY 'a-strong-password';
GRANT ALL PRIVILEGES ON ship_devops.* TO 'ship'@'localhost';
```

To make MySQL listen on 3315, add `port = 3315` and `bind-address = 127.0.0.1` under `[mysqld]` and restart MySQL. With a container:

```bash
podman run -d --name ship-mysql -p 127.0.0.1:3315:3306 -e MYSQL_ROOT_PASSWORD=… mysql:8
```

Then install and start the app:

```bash
npm run deps:install
cp .env.example .env    # set DB_PASSWORD and ADMIN_PASSWORD
npm start               # http://localhost:3000, with restart when loaded server code changes
```

For a production-only checkout, use `npm ci --omit=dev` and start the server with `node src/server.js`.

The first start creates the tables and the starting records: 6 ships, a main store, the modes, 6 fee types, certificate types, marine roles, departments, and the user `admin` with `ADMIN_PASSWORD` (`admin` if it is not set).

**Back up** on the **Backup** page (administrators), or with `mysqldump -P 3315 …` together with the upload folder.

---

## 4. Configuration

The settings are read from `.env` next to the program. A different file can be named with `SHIP_ENV_FILE`; the Windows installers use `C:\ProgramData\ShipDevOps\server.env`.

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | web port |
| `HOST` | 0.0.0.0 | address to listen on |
| `DB_HOST` / `DB_PORT` | 127.0.0.1 / 3315 | MySQL |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | ship / – / ship_devops | database login |
| `DB_SSL` | 0 | `1`: connect to MySQL over TLS. Needed for a MySQL on another computer; `DB_SSL_CA=<ca.pem>` checks its certificate. |
| `ADMIN_PASSWORD` | admin | password of the first `admin` (only used while the users table is empty) |
| `UPLOAD_DIR` | `./uploads` | photos, certificate images, mail attachments |
| `COOKIE_SECURE` | 0 | `1` when the site is served over HTTPS |
| `TRUST_PROXY` | 0 | `1` behind a reverse proxy (correct client IPs for login limits) |
| `SESSION_SECRET` | generated | fixed secret for session cookies (optional) |
| `BACKUP_DIR` | `<UPLOAD_DIR>/.backups` | where **Save on server** keeps backups |

Restart the service after a change:

- Linux: `systemctl restart ship-devops`.
- Windows: the control panel, or `Restart-Service ShipDevOps`.

---

## 5. Development

```bash
npm run deps:install
npm run dev                          # server with restart on file changes, no licence needed (--dev)
node installer/keygen/cli.js init    # once: signing key + license/public-key.js
node installer/keygen/cli.js issue --product server --customer Dev --machine any
```

Both `npm start` and `npm run dev` launch Nodemon through Node and restart the server when JavaScript or JSON files in `src` or `license` change. If Nodemon is missing, run `npm run deps:install` from the repository root to install it into the shared dependencies.

The setup stores the server dependencies in `node_repo/server` and a single copy of the Electron build dependencies in `node_repo/electron`. The usual `node_modules` paths link to those folders. Rerun setup after changing a dependency lockfile or moving a checkout with Windows junctions. Linux and Windows server packages copy the locked server dependencies into their own application folder so each installer is self-contained.

For cached offline builds, use `npm run deps:install -- --offline`. See the [offline developer setup](installer/server-manager/README.md#prepare-a-fresh-windows-checkout-offline) for the cache and Electron runtime.

**Node 18 compatibility.** The project must build and run on Node 18. Use CommonJS dependencies whose `engines.node` allows 18:

- `archiver` stays on 7, because 8 is ESM-only;
- `electron-builder` stays on 25, because 26 needs a newer Node.

**Adding an editable table:**

1. Add the table to `db/schema.sql`. Add a migration in `src/db/migrations.js` if existing databases need it.
2. Describe it in a feature module under `src/resources/` and register any new module in `src/resources/index.js`. Include its table, module, columns, filters and order.
3. Show it with `new TablePanel({ host, resource, module, columns })` in a page script.
4. Add the page to `NAV` in `public/js/core/constants.js`, and the module to `MODULES` in `src/auth/index.js` if it needs its own privilege.

**Project layout**

```
src/
  server.js           Express app: headers, licence gate, auth, static files, routers
  run-nodemon.js      development launcher
  auth/               login, signed sessions, passwords, privileges and licence checks
  db/                 MySQL pool, schema creation, migrations, seed data and synchronization
  http/               shared request helpers, HTTP errors and certificate upload keys
  routes/             API routers grouped by feature and mounted in routes/index.js
  resources/          table definitions grouped by feature and shared CRUD operations
  services/           calendar, materials, ship positions, specifications and amount rounding
  export/             table columns and Excel and Word exports
  portdocs/           Chinese and Russian port-entry forms, data and document renderers
  backup/             SQL dumps, upload archives, backup inspection and restore
db/schema.sql         tables
docs/port-entry-examples/   official example forms (docx / xlsx) used as reference for the port-entry documents
public/               pages (*.html), assets/css/app.css, geo/ (offline map)
  js/core/            shared app shell, API, dialogs, dates, theme and constants
  js/grid/            editable grid, cells, events, shortcuts, suggestions and table panel
  js/charts/, js/maps/   shared charts and map layers
  js/auth/            login and license scripts
  js/<feature>/       index.js entry point and feature-specific modules
license/              license.js (keys, machine id), public-key.js, edition.js, sync.js
installer/
  server/             Linux install.sh, uninstall.sh, INSTALL.md
  make-server-package.sh
  windows/            build-server.js, install.ps1, uninstall.ps1, Install.cmd, INSTALL-WINDOWS.md
  server-manager/     Windows Setup.exe + tray control panel (Electron, NSIS)
  client/             desktop client (Electron): licence screen, tray alerts
  keygen/             licence keygen (Electron program + cli.js)
```
