# MongoDB Atlas connection (shared by the team)

```
mongodb+srv://sonereroglu2621_db_user:<db_password>@cluster0.a8qvdpp.mongodb.net/
```

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to the string above, with `<db_password>` replaced by the password Soner shares in the group (no angle brackets).
3. Everyone uses this same cluster, so seed data and exposures are shared live. The app uses the database `shield`.
4. In Atlas, Network Access must allow your IP (0.0.0.0/0 for tonight).

Only one server should run the matcher at a time against this cluster (Soner's), or simulated recalls produce duplicate exposures.
