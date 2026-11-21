import type {
  AcceptInviteInput,
  DisableTwoFactorInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterStudentInput,
  ResetPasswordInput,
  TwoFactorChallengeAnswer,
} from '@tnp/shared';
import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { AccountService } from './account.service.js';
import type { AuthService } from './auth.service.js';
import type { TwoFactorService } from './two-factor.service.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies.js';
import type { Device } from './token.service.js';

const device = (req: Request): Device => ({
  ip: req.ip,
  userAgent: req.get('user-agent')?.slice(0, 512),
});

const refreshCookie = (req: Request) => {
  const value = (req.cookies as Record<string, unknown>)[REFRESH_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
};

const actor = (req: Request) => {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return req.user;
};

export function createAuthController(
  service: AuthService,
  account: AccountService,
  twoFactor: TwoFactorService,
  isProduction: boolean,
) {
  const signedIn = (res: Response, session: Awaited<ReturnType<AuthService['refresh']>>) => {
    setAuthCookies(res, session, isProduction);
    res.json({ user: session.user });
  };
  const ended = (res: Response) => {
    clearAuthCookies(res, isProduction);
    res.status(204).end();
  };

  return {
    login: (async (req, res) => {
      const result = await service.login(req.body as LoginInput, device(req));
      if ('twoFactorRequired' in result) res.json(result);
      else signedIn(res, result);
    }) satisfies RequestHandler,

    refresh: (async (req, res) => {
      signedIn(res, await service.refresh(refreshCookie(req), device(req)));
    }) satisfies RequestHandler,

    logout: (async (req, res) => {
      await service.logout(refreshCookie(req));
      ended(res);
    }) satisfies RequestHandler,

    logoutAll: (async (req, res) => {
      await service.logoutAll(actor(req), req.ip);
      ended(res);
    }) satisfies RequestHandler,

    endImpersonation: (async (req, res) => {
      signedIn(res, await service.endImpersonation(actor(req), refreshCookie(req), device(req)));
    }) satisfies RequestHandler,

    me: (async (req, res) => {
      res.json({ user: await service.me(actor(req)) });
    }) satisfies RequestHandler,

    sessions: (async (req, res) => {
      res.json({ data: await service.sessions(actor(req), refreshCookie(req)) });
    }) satisfies RequestHandler,

    requestEmailVerification: (async (req, res) => {
      await account.requestEmailVerification(actor(req));
      res.status(202).end();
    }) satisfies RequestHandler,

    confirmEmail: (async (req, res) => {
      await account.confirmEmail((req.body as { token: string }).token);
      res.status(204).end();
    }) satisfies RequestHandler,

    forgotPassword: (async (req, res) => {
      await account.forgotPassword(req.body as ForgotPasswordInput);
      res.status(202).end();
    }) satisfies RequestHandler,

    resetPassword: (async (req, res) => {
      await account.resetPassword(req.body as ResetPasswordInput, req.ip);
      clearAuthCookies(res, isProduction);
      res.status(204).end();
    }) satisfies RequestHandler,

    registerStudent: (async (req, res) => {
      const user = await account.registerStudent(req.body as RegisterStudentInput);
      const session = await service.startSession(user, device(req));
      setAuthCookies(res, session, isProduction);
      res.status(201).json({ user: session.user });
    }) satisfies RequestHandler,

    twoFactorSetup: (async (req, res) => {
      res.json(await twoFactor.setup(actor(req)));
    }) satisfies RequestHandler,

    twoFactorEnable: (async (req, res) => {
      const { code } = req.body as { code: string };
      const { session, recoveryCodes } = await twoFactor.enable(actor(req), code, device(req));
      setAuthCookies(res, session, isProduction);
      res.json({ user: session.user, recoveryCodes });
    }) satisfies RequestHandler,

    twoFactorChallenge: (async (req, res) => {
      const answer = req.body as TwoFactorChallengeAnswer;
      signedIn(res, await twoFactor.answerChallenge(answer, device(req)));
    }) satisfies RequestHandler,

    twoFactorDisable: (async (req, res) => {
      const input = req.body as DisableTwoFactorInput;
      signedIn(res, await twoFactor.disable(actor(req), input, device(req)));
    }) satisfies RequestHandler,

    inviteDetails: (async (req, res) => {
      res.json(await account.inviteDetails(String(req.params.token)));
    }) satisfies RequestHandler,

    acceptInvite: (async (req, res) => {
      const { password } = req.body as AcceptInviteInput;
      const user = await account.acceptInvite(String(req.params.token), password);
      signedIn(res, await service.startSession(user, device(req)));
    }) satisfies RequestHandler,

    revokeSession: (async (req, res) => {
      await service.revokeSession(actor(req), String(req.params.id));
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

export type AuthController = ReturnType<typeof createAuthController>;
