# Device sync protocol

Device sync keeps one person's workouts, plans, exercises and feed account synchronized between their devices. All data is end to end
encrypted.

- **Pairing.** The original device scans a QR code on the new device.
- **Initial sync.** The original device sends its entire state, which replaces the data on the new device. Workouts on the new device
  can be [preserved](#replacing-bobs-data).
- **Updates.** Each device sends its changes to the inbox of every other device. With [live sync](#live-sync) on, changes arrive as
  they happen, including each set of a workout in progress.

**Alice** and **Bob** are two devices that belong to the same person. Alice is the original device, and Bob is the new device. Where a
third device matters, **Carol** is another of that person's devices. Any number of devices can sync.

## Keys

Each device has its own AES-GCM key, which encrypts the messages sent **to** that device. Devices exchange keys during pairing, and
learn the keys of any other devices through [`addDevice`](#more-than-two-devices).

| Key                         | Lifetime                                        | Used for                                                           |
| --------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| Bob's RSA key pair          | While Bob shows the pair screen                 | Encrypting Alice's `PairInvite`. The public key is in the QR code. |
| `identity.decryptionKey`    | Until a device is [removed](#removing-a-device) | Decrypting messages sent to this device                            |
| `DeviceSyncReceiver.aesKey` | Until a device is [removed](#removing-a-device) | Encrypting messages to that receiver                               |

## Registering

A device registers with the server when it first pairs, and receives a `deviceSyncId` and a secret.

- The secret is required to fetch and acknowledge the messages in the device's inbox.
- The [inbox token](#inbox-token) is required to put a message in that inbox.
- Unused registrations are deleted ([see Server cleanup](#server-cleanup)).

Device sync is assigned to a [backend](./Backends.md) in the same way as the feed. Every device must use the same device sync backend.

- Changes to the device sync backend aren't synced. A new URL or header must be entered on each device.
- Moving to another backend requires stopping sync and pairing the devices again.

## Pairing protocol

1. Bob generates an RSA key pair and an AES key, [registers](#registering) with the [inbox token](#inbox-token) of the RSA public key,
   connects to the device sync SignalR hub, and shows a QR code of the [pairing link](#pairing-link).
2. The user scans the QR code with Alice, and [confirms](#what-protects-pairing).
3. Alice puts a `PairInvite` in Bob's inbox, encrypted with Bob's public key.
4. Bob switches to the inbox token of its AES key, and sends that key to Alice in a `rotateKey`, encrypted with Alice's AES key.
5. Alice shows that Bob is connected, and sends the [initial sync](#initial-sync), encrypted with Bob's AES key.
6. Bob [replaces its data](#replacing-bobs-data), once the user has [confirmed the connection](#what-protects-pairing).
7. Bob sends Alice a `pairingResult`, which finishes pairing.

```mermaid
sequenceDiagram
    participant Alice as Alice (original device)
    participant LiftLog as LiftLog Server
    participant Bob as Bob (new device)
    Bob->>LiftLog: Connect to the device sync hub
    Bob->>Alice: QR code of the pairing link:<br/>Bob's device id, RSA public key
    Alice->>Alice: User confirms sending all data
    Alice->>LiftLog: Bob's inbox: PairInvite with Alice's device id, AES key<br/>(encrypted with Bob's public key)
    LiftLog->>Bob: PairInvite
    Bob->>LiftLog: Alice's inbox: rotateKey with Bob's AES key<br/>(encrypted with Alice's AES key)
    LiftLog->>Alice: rotateKey
    Alice->>Alice: Show that Bob is connected
    Bob->>Bob: User confirms that Alice shows Bob as connected
    Alice->>LiftLog: Bob's inbox: entire state<br/>(encrypted with Bob's AES key)
    LiftLog->>Bob: Entire state
    Bob->>Bob: Replace all data, finish pairing
    Bob->>LiftLog: Alice's inbox: pairingResult<br/>(encrypted with Alice's AES key)
    LiftLog->>Alice: pairingResult
    Alice->>Alice: Finish pairing
    Bob->>LiftLog: Delete Bob's old feed account
```

### Pairing link

The QR code is a link, which the phone's camera app opens in LiftLog. The link can also be shared from Bob.

```
https://app.liftlog.online/device-sync/pair#id=DEVICE_ID&key=PUBLIC_KEY
```

- `DEVICE_ID` is Bob's device id.
- `PUBLIC_KEY` is Bob's RSA public key, base64url encoded.
- `&backend=URL` is added when Bob doesn't use the built-in backend. If Alice uses a different backend, Alice shows an error instead of
  the confirmation.
- `&feed=false` is added when Bob [doesn't sync the feed](#devices-without-the-feed).

These values are in the URL fragment, which browsers never send to a server.

### What protects pairing

- **The server can't pretend to be Alice.** Bob's public key is only in the QR code, and a `PairInvite` can't be written without it.
- **Alice asks before sending.** A link that someone else made looks the same as a real one. Nothing is sent until the user confirms.
- **Bob asks before replacing.** Someone who photographs the QR code can send Bob a `PairInvite` before Alice does. Alice then doesn't
  show Bob as connected, and the user cancels on Bob.

### PairInvite

A `PairInvite` has Alice's device id, name and AES key. The JSON is split into pieces of 122 bytes, and each piece is encrypted with
RSA-OAEP and SHA-256. Bob only accepts the first `PairInvite`.

### Replacing Bob's data

Bob's data is replaced in one transaction, once the entire initial sync has arrived and the user has confirmed the connection. If
pairing fails before then, Bob's data is unchanged. Bob's old feed account is then deleted from the server.

Bob's workouts can be kept. They are sent to the other devices after pairing, with the custom exercises they use. If a workout is on
both devices, Alice's version is used.

## Syncing

### Messages

Every message has a `messageId`, `senderDeviceSyncId`, `sentAt` and one of these `contents`:

| Type             | Contents                                               | On receipt                                                   |
| ---------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| `patch`          | Changed records                                        | Apply each record that [wins](#conflicts)                    |
| `rotateKey`      | Bob's name and AES key                                 | Start the initial sync                                       |
| `pairingResult`  | `copied` or `cancelled`                                | Finish or stop pairing                                       |
| `addDevice`      | The id, name and AES key of another device, and whether it syncs the feed | Start [syncing with the device](#more-than-two-devices) |
| `removeDevice`   | The id of a device, and new keys for the others        | [Forget the device](#removing-a-device) and switch keys      |
| `driftCheck`     | One hash per type of record                            | Reply if any hash is different ([Drift check](#drift-check)) |
| `recordVersions` | The version of every record, for the types that differ | Send a patch with the records that the sender is missing     |

The server limits each message to 128 KB, which also limits how big an inbox can get. A larger message is split into parts of 90 KB,
each encrypted with the receiver's AES key, and the receiver joins them. The format of a part never changes, because every app version
must be able to join a message before reading its version.

### Sending and receiving

- **Unsent records.** Each device stores which records each receiver still needs, and builds the patches when it sends them. Only the
  latest value of a record is sent.
- **Server inbox.** The server keeps a message until the receiver has saved and acknowledged it. The server can't see the sender or the
  contents.
- **Order.** Messages can arrive twice or in any order, and every device ends up with the same records.
- **Replacing old messages.** An offline device only needs the latest version of a workout in progress. These patches and drift checks
  have a `replaceKey`, and the server deletes any unacknowledged message with the same key. The `replaceKey` is an HMAC, which doesn't
  reveal what the message is about.
- **Newer app versions.** A message from a newer app version waits on the device until the app is updated. The app asks the user to update.

### Inbox token

Only paired devices can put messages in an inbox. The token is the HMAC-SHA256 of `device-sync-inbox`, with the receiver's AES key as
the HMAC key. A `PairInvite` uses Bob's RSA public key instead.

A device gives the server its token every time it fetches its inbox. Once a device has a new key, the old token stops working.

### Live sync

Live sync is a setting that is off by default, because it keeps a connection to the server open while the app is open.

- **On.** The device stays connected to the device sync hub while the app is open, and shares its [workout in
  progress](#workout-in-progress).
- **Off.** The device fetches its inbox when the app opens or returns to the foreground. Its own changes are still sent as they happen.

The hub only delivers inbox messages faster, and never replaces the inbox. Both devices use the hub during pairing, whatever the
setting.

### Patches

A patch contains whole records. Each record has an `id`, a `value`, the `changedAt` time of its last change, and `changedBy`, the
device that changed it. A deleted record has a `value` of `null`.

| Field                                          | Contents                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `sessions`, `programs`                         | Workouts and plans                                               |
| `exercises`                                    | Custom exercises, and edited built-in exercises                  |
| `activeSessionId`, `activeProgramId`           | The workout in progress and the active plan                      |
| `workoutTimers`                                | The running timers of the workout in progress                    |
| `feed.account`                                 | The [feed account](#feed-account), with its keys and its backend |
| `feed.friends`                                 | Friends and friend requests                                      |
| `feed.receivedReactions`, `feed.sentReactions` | Cheers                                                           |

Settings, feed items, deleted built-in exercises, and backends other than the feed's aren't synced.

### Conflicts

The change with the latest `changedAt` wins, and nothing is merged within a record. If two are equal, the higher `changedBy` wins. Each
device also stores the version of deleted records. Otherwise a late edit would bring them back.

### Drift check

The drift check repairs records that a device missed. Once a day, when the app opens or returns to the foreground:

1. Alice sends Bob a hash of the record versions for each type of record.
2. If a hash is different, Bob replies with its versions for that type.
3. Alice sends Bob the records that Bob is missing.

### Initial sync

Alice sends every record in patches of 50. The last patch has `isEndOfInitialSync` set. Bob stores the patches, and applies them
together once all of them have arrived.

### Workout in progress

A workout in progress syncs between devices that have live sync on, and can be continued on any of them. Other devices receive the
workout once it is finished.

- **Finishing.** Only the device where the workout is finished publishes it to the feed and exports it to the health app.
- **Auto-finish.** Only the device that last changed the workout finishes it automatically, and only after fetching its inbox. Another
  device could overwrite newer sets.
- **Timers.** Every device shows the rest timer and notifications. A timer is sent as its start time.
- **Leaving.** A device can leave the workout, which continues on the others. Leaving isn't synced.
- **iOS.** An iPhone in the background isn't connected, and doesn't know about sets from another device until the app is opened.

## Devices

### More than two devices

Every device sends its own changes directly to every other device. When Carol pairs with Alice, Alice sends Bob and Carol an
`addDevice` about each other. A device passes on an `addDevice` for a device that it didn't know.

### Removing a device

A removed device still has everyone's keys, and removing it causes a key rotation to occur:

1. Alice generates new keys for every remaining device, and sends them to Carol in a `removeDevice`, encrypted with Carol's old key.
   One device chooses all of the keys, because two devices could otherwise lose each other's.
2. Alice and Carol switch keys, and Bob can no longer send them anything.
3. Alice sends Bob a `removeDevice` without keys. If Bob receives it, Bob stops syncing and [forgets the feed account](#devices-without-the-feed).

### Stopping sync on a device

Bob deletes its registration, forgets its keys and the feed account, and keeps its workouts, plans and exercises. Bob sends the other
devices a `removeDevice` with its own id, and they forget Bob. If the message is lost, they forget Bob once the server says that its
inbox doesn't exist.

The last remaining device stops syncing too, and keeps the feed account.

### Server cleanup

The server deletes a device and its entire inbox once the device hasn't connected for 90 days.

If the device comes back:

- It sends its unsent changes to the devices that still exist. Pairing again replaces the data on the device, and the changes would
  otherwise be lost.
- It then stops syncing, and has to be paired again. The other devices have forgotten it, and it has missed the changes that were in
  its deleted inbox. Pairing again gives it a full copy.

## Feed account

Every device uses the same feed account.

- **Backend.** The account only exists on one server, and is synced in the same record as that server's URL and headers.
- **Creating and deleting.** Applying a patch never creates or deletes an account.
- **Feed inbox.** Every device polls the same feed inbox. The first device to receive a friend request or cheer sends it to the others
  in a patch.
- **Key rotation.** If two devices [rotate the feed key](./FeedProcess.md#key-rotation) at once, the latest wins. The other device
  rotates the key again, and friends removed on either device don't receive the final key.

### Devices without the feed

A device can sync everything except the feed account, friends and cheers. The CLI pairs this way, because a device that has the feed
account can still use the account after the device is removed.

- Bob asks for this in the [pairing link](#pairing-link), and Alice tells the other devices in the `addDevice`.
- The other devices never send feed records to Bob, and leave the feed out of their drift checks with Bob.
- A device that stops syncing or is removed only forgets the feed account if one of its other devices syncs the feed. The last device with
  the feed keeps the account.
- Bob can't be the original device for another device.

## Where the code is

Paths are under `app/src/`, unless they start with `packages/`, which is `app/packages/`.

- `components/device-sync/`, `app/device-sync/` and `app/(tabs)/settings/device-sync/` - the screens.
- `store/device-sync/` - the Redux state, showing received changes, and when to send and fetch. Every write to synced data has to use
  `commit-synced-change.ts`.
- `packages/sync/src/device-sync/` - the protocol: pairing, removing devices, the outbox, the inbox, the changes, the initial
  sync, the drift check and the hub connection. `DeviceSyncHost` in `host.ts` is what the protocol needs from the program that it runs in, and
  `store/device-sync/device-sync-host.ts` implements `DeviceSyncHost` with Redux.
- `packages/cli/` - the [CLI](./Cli.md). `sync-device.ts` implements `DeviceSyncHost` without Redux.
- `packages/sync/src/api/` - the server requests.
- `services/device-sync-hub-service.ts` - when the app is connected to the hub.
- `packages/sync/src/device-sync-encryption-service.ts` and `packages/sync/src/pairing-link.ts` - the encryption and the pairing link.
- `packages/sync/src/db/device-sync.ts` and `packages/sync/src/db/device-sync-records.ts` - the `device_sync` tables. Backups never include them, because they have the
  device's secret and keys.
- `packages/models/src/device-sync-models.ts` and `packages/models/src/storage/versions/*/device-sync.ts` - the messages and their [migrations](./Migrations.md).
