import { Database } from './database';
import { and, eq } from 'drizzle-orm';
import { feedOutboxSchema } from './schema';
import { InboxMessageJSON, toBase64Uint8ArrayJSON } from '@liftlog/models/storage/versions/latest';

export interface OutboxMessage {
  messageId: string;
  recipientId: string;
  type: InboxMessageJSON['type'];
  encryptedMessage: Uint8Array[];
}

export function enqueueOutboxMessages(db: Database, messages: OutboxMessage[], nowMs = Date.now()) {
  if (!messages.length) {
    return;
  }
  db.insert(feedOutboxSchema)
    .values(
      messages.map((message) => ({
        messageId: message.messageId,
        recipientId: message.recipientId,
        type: message.type,
        encryptedMessage: message.encryptedMessage.map(toBase64Uint8ArrayJSON),
        createdAtMs: nowMs,
        nextAttemptAtMs: nowMs,
      })),
    )
    .run();
}

export function deleteOutboxMessagesTo(db: Database, recipientId: string) {
  db.delete(feedOutboxSchema).where(eq(feedOutboxSchema.recipientId, recipientId)).run();
}

export function replaceOutboxMessage(db: Database, message: OutboxMessage, nowMs = Date.now()) {
  db.delete(feedOutboxSchema)
    .where(and(eq(feedOutboxSchema.recipientId, message.recipientId), eq(feedOutboxSchema.type, message.type)))
    .run();
  enqueueOutboxMessages(db, [message], nowMs);
}
