import { PasswordResetInvalidError } from '../errors/auth.errors.js';
import type { UserAccountRepository } from '../ports/identity.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type {
  PasswordResetRepository,
  PasswordResetUnitOfWork,
} from '../ports/password-reset.repository.js';
import type { Clock } from '../ports/system.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';

export interface RequestPasswordResetCommand {
  email: string;
}

interface RequestPasswordResetDependencies {
  userAccounts: UserAccountRepository;
  passwordResets: PasswordResetRepository;
  opaqueTokens: OpaqueTokenService;
  mailSender: MailSender;
  clock: Clock;
  resetTokenTtlMs: number;
  webAppUrl: string;
}

/**
 * Deliberately succeeds for unknown emails too — whether an account exists
 * is not information this endpoint gives away.
 */
export const createRequestPasswordReset =
  (dependencies: RequestPasswordResetDependencies) =>
  async (command: RequestPasswordResetCommand): Promise<void> => {
    const email = command.email.trim().toLowerCase();
    const user = await dependencies.userAccounts.findByEmailWithCredentials(email);
    if (!user) return;

    const token = dependencies.opaqueTokens.generate();
    const expiresAt = new Date(
      dependencies.clock.now().getTime() + dependencies.resetTokenTtlMs,
    );
    await dependencies.passwordResets.create({
      userId: user.id,
      tokenHash: token.hash,
      expiresAt,
    });

    await dependencies.mailSender.sendPasswordReset({
      to: email,
      resetUrl: `${dependencies.webAppUrl}/reset-password?token=${token.token}`,
      expiresAt,
    });
  };

export type RequestPasswordReset = ReturnType<typeof createRequestPasswordReset>;

export interface ResetPasswordCommand {
  token: string;
  password: string;
}

interface ResetPasswordDependencies {
  passwordResets: PasswordResetRepository;
  unitOfWork: PasswordResetUnitOfWork;
  passwordHasher: PasswordHasher;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
}

export const createResetPassword =
  (dependencies: ResetPasswordDependencies) =>
  async (command: ResetPasswordCommand): Promise<void> => {
    const now = dependencies.clock.now();
    const resetToken = await dependencies.passwordResets.findByTokenHash(
      dependencies.opaqueTokens.hash(command.token),
    );
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt.getTime() <= now.getTime()) {
      throw new PasswordResetInvalidError();
    }

    // Hash outside the transaction (argon2 is deliberately slow); then the
    // guarded token consumption, password update, and session revocation
    // commit together — a failure cannot burn the token without changing
    // the password.
    const passwordHash = await dependencies.passwordHasher.hash(command.password);
    const committed = await dependencies.unitOfWork.commitReset({
      tokenId: resetToken.id,
      userId: resetToken.userId,
      passwordHash,
      now,
    });
    if (!committed) throw new PasswordResetInvalidError();
  };

export type ResetPassword = ReturnType<typeof createResetPassword>;
