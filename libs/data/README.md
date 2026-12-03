# @my-portal/data

Repository interfaces that features use to read and write data, with one adapter per storage:
- **Finance today:** the server's Mongoose models run on SQLite locally and on the desktop (`apps/server/src/sqlite`), and on MongoDB in the cloud.
- **New spaces:** encrypted, local-first SQLite on desktop, mobile, TV and Raspberry Pi.

Features depend only on the interfaces, so a space moves from MongoDB to SQLite without changing its screens.
