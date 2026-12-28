import { Database } from '../database';
import { explodeSessions } from './explode-sessions';
import { mergeFollowsIntoFriends } from './merge-follows-into-friends';

export interface JsMigration {
  id: string;
  after: string;
  run: (tx: Database) => void;
}

export const jsMigrations: JsMigration[] = [explodeSessions, mergeFollowsIntoFriends];
