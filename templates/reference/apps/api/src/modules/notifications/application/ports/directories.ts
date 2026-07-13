/** Read-only lookups into neighbouring contexts, kept behind ports. */

export interface RecipientDirectory {
  findRecipient(userId: string): Promise<{ email: string; displayName: string } | null>;
}

export interface IncidentTitleDirectory {
  getTitle(incidentId: string): Promise<string | null>;
}
