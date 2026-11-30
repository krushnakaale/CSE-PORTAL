import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { api, zodValidator } from '../../services/api';
import { User } from '../../types';
import { StatusAlert } from '../../components/ui/UiPrimitives';

const loginSchema = z.object({
  username: z.string().min(1, 'User ID is required').max(100),
  password: z.string().min(1, 'Password is required').max(256),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const ROLES = [
  { role: 'Admin', desc: 'Manage all 14 public sections, drafts, media, users, themes, and analytics.' },
  { role: 'HOD', desc: 'Oversee department academic records, result publishing, enquiries, and events.' },
  { role: 'Faculty', desc: 'Manage subjects, batch attendance, timetables, assignments, and grades.' },
  { role: 'Student', desc: 'Track attendance percentage, timetable, submit assignments, view results, and RSVP events.' },
];

export function LoginPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodValidator(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError('');
    try {
      const user = await api<User>('login', 'POST', values);
      setValue('password', '');
      onLogin(user);
      navigate('/portal', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Sign in failed');
    }
  };

  return (
    <section className="mx-auto my-6 grid max-w-5xl grid-cols-1 items-center gap-8 lg:my-10 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
      <div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
          <ShieldCheck className="h-4 w-4" /> CSE / SECURE WORKSPACE
        </span>
        <h1 className="mt-3 mb-3.5 text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
          Department Portal Sign In
        </h1>
        <p className="mb-6 max-w-md text-base text-muted">
          Sign in with your assigned department credentials to access role-based
          academic operations, CMS publishing, and live analytics.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLES.map((item) => (
            <div
              key={item.role}
              className="studio-card flex flex-col gap-1 border border-line bg-surface p-3.5 shadow-xs"
            >
              <strong className="text-xs font-bold uppercase tracking-wider text-accent-text">
                {item.role}
              </strong>
              <span className="text-xs leading-relaxed text-muted">{item.desc}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="studio-card border border-line bg-surface p-6 shadow-lg sm:p-9">
        <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent/12 text-accent-text">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mb-1 text-2xl font-bold tracking-tight text-ink">Welcome back</h2>
        <p className="mb-5 text-sm text-muted">
          Enter your User ID and password to continue.
        </p>

        <div className="mb-4">
          <StatusAlert kind="error" message={serverError} onClose={() => setServerError('')} />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            User ID
            <input
              autoComplete="username"
              placeholder="e.g. admin, hod, faculty, student"
              {...register('username')}
              className="w-full"
            />
            {errors.username && (
              <span className="text-xs font-medium text-red-600">{errors.username.message}</span>
            )}
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            Password
            <div className="flex items-center gap-2">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                {...register('password')}
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-bg px-3.5 text-xs font-semibold text-ink hover:border-accent-text"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password && (
              <span className="text-xs font-medium text-red-600">{errors.password.message}</span>
            )}
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            className="studio-btn mt-2 min-h-[44px] w-full bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-90 disabled:opacity-60"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in to Portal'}
          </button>
        </form>
      </div>
    </section>
  );
}
