import type { Employee, RoleType } from "@/types";
import type { TranslationDictionary } from "@/lib/i18n";

/** Name of a role in the language of `t`. */
export function roleLabel(role: RoleType, t: TranslationDictionary): string {
  return role === "administrator"
    ? t.administratorRole
    : role === "hr_development"
      ? t.hrDevelopmentRole
    : role === "hr"
      ? t.hrRole
      : role === "manager"
        ? t.managerRole
        : t.employeeRole;
}

/** Round avatar: the photo, or the initial on the indigo accent. Sized by the caller. */
export function Avatar({ user, className }: { user: Pick<Employee, "name" | "avatarUrl">; className: string }) {
  return user.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      src={user.avatarUrl}
      className={`${className} rounded-full object-cover outline -outline-offset-1 outline-white/10`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} flex items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white outline -outline-offset-1 outline-white/10`}
    >
      {user.name.charAt(0)}
    </span>
  );
}
