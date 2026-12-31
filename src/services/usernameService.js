import Admin from "../models/Admin.js";
import Owner from "../models/Owner.js";
import VetAccount from "../models/VetAccount.js";

async function findAccountRoles(username, { excludeOwnerId } = {}) {
  const value = username.trim();
  const ownerQuery = { username: value };
  if (excludeOwnerId !== undefined) ownerQuery._id = { $ne: excludeOwnerId };

  const [admin, owner, vetAccount] = await Promise.all([
    Admin.exists({ username: value }),
    Owner.exists(ownerQuery),
    VetAccount.exists({ username: value }),
  ]);

  return [
    ...(admin ? ["admin"] : []),
    ...(owner ? ["owner"] : []),
    ...(vetAccount ? ["vet"] : []),
  ];
}

async function findCrossRoleDuplicates() {
  const [admins, owners, vetAccounts] = await Promise.all([
    Admin.distinct("username"),
    Owner.distinct("username"),
    VetAccount.distinct("username"),
  ]);
  const rolesByUsername = new Map();

  for (const [role, usernames] of [
    ["admin", admins],
    ["owner", owners],
    ["vet", vetAccounts],
  ]) {
    for (const username of usernames) {
      if (typeof username !== "string" || !username.trim()) continue;
      const value = username.trim();
      const roles = rolesByUsername.get(value) || [];
      roles.push(role);
      rolesByUsername.set(value, roles);
    }
  }

  return Array.from(rolesByUsername, ([username, roles]) => ({ username, roles }))
    .filter(({ roles }) => roles.length > 1);
}

async function reportCrossRoleDuplicates() {
  const duplicates = await findCrossRoleDuplicates();
  if (duplicates.length) {
    console.error(
      "Existing usernames are shared across roles; no accounts were changed:",
      JSON.stringify(duplicates),
    );
  }
  return duplicates;
}

export default { findAccountRoles, findCrossRoleDuplicates, reportCrossRoleDuplicates };
