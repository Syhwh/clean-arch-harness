import type { IncidentSeverity } from '@incidentflow/contracts';
import { AssigneeNotEligibleError } from '../errors/incident.errors.js';
import { createIncidentReportedEvent } from '../events/incident.events.js';
import type { IncidentReportUnitOfWork } from '../ports/incident-report.unit-of-work.js';
import type { MemberDirectory } from '../ports/member-directory.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanReportIncident,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface ReportIncidentCommand {
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
  title: string;
  description: string;
  severity: IncidentSeverity;
  affectedService: string;
  assigneeId?: string | null;
}

interface ReportIncidentDependencies {
  unitOfWork: IncidentReportUnitOfWork;
  memberDirectory: MemberDirectory;
  clock: Clock;
  ids: IdGenerator;
}

export const createReportIncident =
  (dependencies: ReportIncidentDependencies) => async (command: ReportIncidentCommand) => {
    assertCanReportIncident({ id: command.actorId, role: command.actorRole });

    const assigneeId = command.assigneeId ?? null;
    if (
      assigneeId !== null &&
      !(await dependencies.memberDirectory.isActiveMember(assigneeId, command.organizationId))
    ) {
      throw new AssigneeNotEligibleError();
    }

    return dependencies.unitOfWork.commitReport({
      incident: {
        organizationId: command.organizationId,
        createdBy: command.actorId,
        title: command.title,
        description: command.description,
        severity: command.severity,
        affectedService: command.affectedService,
        assigneeId,
      },
      buildEvent: (created) =>
        createIncidentReportedEvent(
          {
            incidentId: created.id,
            organizationId: created.organizationId,
            actorId: command.actorId,
            severity: created.severity,
            initialStatus: created.status,
          },
          dependencies.clock,
          dependencies.ids,
        ),
    });
  };

export type ReportIncident = ReturnType<typeof createReportIncident>;
