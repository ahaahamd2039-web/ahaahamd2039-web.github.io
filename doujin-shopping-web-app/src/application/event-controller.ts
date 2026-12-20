import {
  sortEvents,
  validateEventInput,
  validateEventPatch,
  type DateOrder,
  type Event,
  type EventInput,
  type EventPatch,
  type Id,
} from '../domain'
import type { ApplicationDependencies } from './dependencies'

/** EventControllerが利用するイベント永続化境界。 */
export interface EventRepositoryPort {
  create(event: Event): Promise<Event>
  list(): Promise<Event[]>
  update(
    eventId: Id,
    patch: EventPatch & Readonly<Pick<Event, 'updatedAt'>>,
  ): Promise<Event>
  delete(eventId: Id): Promise<void>
}

export interface EventControllerRepositories {
  readonly events: EventRepositoryPort
}

const deletionConfirmed = Symbol('event-deletion-confirmed')

/** 確認操作を完了した後だけ生成できるイベント削除コマンド。 */
export type ConfirmedEventDeletionCommand = Readonly<{
  eventId: Id
  [deletionConfirmed]: true
}>

/** UIの削除確認が成立した時点でイベント削除コマンドを生成する。 */
export function confirmEventDeletion(
  eventId: Id,
): ConfirmedEventDeletionCommand {
  return Object.freeze({
    eventId,
    [deletionConfirmed]: true as const,
  })
}

function isConfirmedDeletion(
  command: ConfirmedEventDeletionCommand,
): boolean {
  return command?.[deletionConfirmed] === true
}

/** イベント管理の操作を検証・並べ替え・永続化へ接続する。 */
export class EventController {
  private readonly dependencies: ApplicationDependencies<EventControllerRepositories>

  constructor(
    dependencies: ApplicationDependencies<EventControllerRepositories>,
  ) {
    this.dependencies = dependencies
  }

  async listEvents(order: DateOrder): Promise<Event[]> {
    const events = await this.dependencies.repositories.events.list()
    return sortEvents(events, order)
  }

  async createEvent(input: EventInput): Promise<Event> {
    const validatedInput = validateEventInput(input)
    const timestamp = this.dependencies.clock.now().toISOString()
    const event: Event = {
      id: this.dependencies.uuidGenerator.generate(),
      ...validatedInput,
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    return this.dependencies.repositories.events.create(event)
  }

  async updateEvent(eventId: Id, patch: EventPatch): Promise<Event> {
    const validatedPatch = validateEventPatch(patch)
    return this.dependencies.repositories.events.update(eventId, {
      ...validatedPatch,
      updatedAt: this.dependencies.clock.now().toISOString(),
    })
  }

  async deleteEvent(command: ConfirmedEventDeletionCommand): Promise<void> {
    if (!isConfirmedDeletion(command)) {
      throw new TypeError('イベント削除には確認済みのコマンドが必要です。')
    }
    await this.dependencies.repositories.events.delete(command.eventId)
  }
}
