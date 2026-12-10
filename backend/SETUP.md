\# Local backend setup — Windows



\## Requirements



\- Node.js 20.19+ or 22.12+.

\- MySQL Community Server 8.4 running locally on port 3306.

\- No Docker required.



Run PowerShell commands from the backend folder unless stated otherwise.



\## 1. Install dependencies



```powershell

npm.cmd ci

```



\## 2. Create the database and local app account



Open the MySQL client from PowerShell:



```powershell

\& "C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysql.exe" -h 127.0.0.1 -P 3306 -u root -p

```



Enter your own local root password when prompted.



At mysql>, run the following. Replace the password placeholder with

your own local app password, keeping the SQL quotes.



```sql

CREATE DATABASE resky

&#x20; CHARACTER SET utf8mb4

&#x20; COLLATE utf8mb4\_0900\_ai\_ci;



CREATE USER 'resky\_app'@'localhost'

&#x20; IDENTIFIED BY 'REPLACE\_WITH\_YOUR\_LOCAL\_APP\_PASSWORD';



GRANT SELECT, INSERT, UPDATE, DELETE

&#x20; ON resky.\*

&#x20; TO 'resky\_app'@'localhost';

```



These instructions assume a fresh database and account. If either

already exists, inspect it before proceeding; do not delete existing data.



\## 3. Import the schema and sample data



While logged in as root, select the database:



```sql

USE resky;

```



Import these files in order using their absolute paths.

Replace C:/path/to/project with your actual project path.

Use forward slashes.



```sql

SOURCE C:/path/to/project/backend/database/001\_initial.sql;

SOURCE C:/path/to/project/backend/database/002\_more\_sample\_flights.sql;

```



Stop if an import reports an error.



The initial SQL file is for an empty database and is not a repeatable

migration. Do not import it over an existing setup.



Verify:



```sql

SELECT COUNT(\*) AS flight\_count FROM flights;

SELECT COUNT(\*) AS flight\_seat\_count FROM flight\_seats;

```



Expected: 15 flights and 2700 flight-seat records.



Exit the client:



```sql

exit;

```



\## 4. Configure environment variables



In PowerShell, copy the example only if .env does not already exist:



```powershell

if (-not (Test-Path .env)) {

&#x20; Copy-Item .env.example .env

}

notepad .env

```



Set DB\_PASSWORD to your local app account's password.

Do not use the root password for the application.



\## 5. Supply your local MySQL server's public key



The current db.js reads backend/mysql-public-key.pem.



For the default MySQL 8.4 installation, open PowerShell as administrator

and copy ONLY the public key, using your actual project path:



```powershell

Copy-Item -LiteralPath "C:\\ProgramData\\MySQL\\MySQL Server 8.4\\Data\\public\_key.pem" -Destination "C:\\path\\to\\project\\backend\\mysql-public-key.pem"

```



If MySQL uses a custom data directory, use that directory instead.

Do not change the data directory's permissions.



Never copy or share private\_key.pem. Each developer supplies the public

key from their own local MySQL installation.



Return to a normal PowerShell window for running the backend.



\## 6. Start and verify



From backend:



```powershell

npm.cmd run dev

```



Open:

\- http://localhost:3000/api/health

\- http://localhost:3000/api/health/db



The database health response should be:



```json

{"status":"ok","database":"connected"}

```



See API.md for the flight-search contract.



Sample flight dates are fixed in December 2026. Searches reject past

dates, so fixtures will need updating for demonstrations after those dates.



\## Local files



Do not commit:

\- .env

\- node\_modules/

\- mysql-public-key.pem



The SQL files do not create app accounts or contain their passwords.

Frontend proxy/CORS integration is still to be configured with the

frontend developer.

