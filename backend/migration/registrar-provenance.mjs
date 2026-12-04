const defaultRegistrar = {
  userId: "REG-00001",
  username: "registrar",
  email: "registrar@example.com",
  firstName: "Maria",
  lastName: "Santos",
  role: "registrar",
};

const defaultAdmin = {
  userId: "ADM-00001",
  username: "admin",
  email: "admin@piat.edu.ph",
  firstName: "System",
  lastName: "Administrator",
  role: "admin",
};

function matchesMetadata(account, metadata) {
  return Object.entries(metadata).every(([field, value]) => account[field] === value);
}

export function classifyRegistrarProvenance(users) {
  const registrars = users.filter((user) => user.role === "registrar");
  const defaultAdminRecord = users.find((user) => matchesMetadata(user, defaultAdmin));
  const defaultRegistrarMatches = registrars.filter((user) =>
    matchesMetadata(user, defaultRegistrar),
  );
  const confirmedSynthetic = defaultAdminRecord
    ? defaultRegistrarMatches.filter((user) => user.createdAt === defaultAdminRecord.createdAt)
    : [];
  const confirmedIds = new Set(confirmedSynthetic.map((user) => user.id));

  return {
    registrars,
    confirmedSynthetic,
    unconfirmed: registrars.filter((user) => !confirmedIds.has(user.id)),
    defaultRegistrarMatches,
    defaultAdminFound: Boolean(defaultAdminRecord),
  };
}
