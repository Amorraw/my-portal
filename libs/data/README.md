# @my-portal/data

Repository interfaces that features use to read and write data, with one adapter per storage:
- **MongoDB** (now): the finance server's Mongoose models, on the desktop (bundled mongod) and in the cloud.
- **SQLite** (next, per space): encrypted, local-first storage on desktop, mobile, TV and Raspberry Pi.

Features depend only on the interfaces, so a space moves from MongoDB to SQLite without changing its screens.
