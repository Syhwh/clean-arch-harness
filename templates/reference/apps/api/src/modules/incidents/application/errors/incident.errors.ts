export class IncidentNotFoundError extends Error {
  public readonly code = 'INCIDENT_NOT_FOUND';

  public constructor() {
    super('Incident was not found.');
    this.name = 'IncidentNotFoundError';
  }
}

export class IncidentActionForbiddenError extends Error {
  public readonly code = 'INCIDENT_ACTION_FORBIDDEN';

  public constructor() {
    super('The actor is not allowed to perform this incident action.');
    this.name = 'IncidentActionForbiddenError';
  }
}

export class IncidentStatusChangeNotSupportedError extends Error {
  public readonly code = 'INCIDENT_STATUS_CHANGE_NOT_SUPPORTED';

  public constructor() {
    super('Use the resolve action to move an incident to resolved.');
    this.name = 'IncidentStatusChangeNotSupportedError';
  }
}

export class AssigneeNotEligibleError extends Error {
  public readonly code = 'INCIDENT_ASSIGNEE_NOT_ELIGIBLE';

  public constructor() {
    super('The assignee must be an active member of the organization.');
    this.name = 'AssigneeNotEligibleError';
  }
}

export class MentionInvalidError extends Error {
  public readonly code = 'INCIDENT_MENTION_INVALID';

  public constructor() {
    super('Every mentioned user must be an active member of the organization.');
    this.name = 'MentionInvalidError';
  }
}

export class CommentNotFoundError extends Error {
  public readonly code = 'INCIDENT_COMMENT_NOT_FOUND';

  public constructor() {
    super('The comment was not found.');
    this.name = 'CommentNotFoundError';
  }
}

export class TaskNotFoundError extends Error {
  public readonly code = 'TASK_NOT_FOUND';

  public constructor() {
    super('The task was not found.');
    this.name = 'TaskNotFoundError';
  }
}

export class IncidentConcurrencyError extends Error {
  public readonly code = 'INCIDENT_CONCURRENCY_CONFLICT';

  public constructor() {
    super('The incident changed while the operation was being processed.');
    this.name = 'IncidentConcurrencyError';
  }
}
