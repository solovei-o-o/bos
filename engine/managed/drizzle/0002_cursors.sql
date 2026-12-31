CREATE TABLE bos_cursors (
  reader TEXT NOT NULL, room TEXT NOT NULL, seq INTEGER NOT NULL,
  box TEXT NOT NULL,
  PRIMARY KEY(reader,room)
);
