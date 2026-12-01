const OWNER_EMAIL = 'minazp3c@gmail.com';

function allowedEmails() {
  return (process.env.RRICO_ALLOWED_EMAILS || OWNER_EMAIL)
    .split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
}

export default {
  userValidate(event) {
    if (!allowedEmails().includes(String(event.user.email || '').toLowerCase())) return event.deny();
  },
  userSignup(event) {
    return {
      user: {
        ...event.user,
        appMetadata: {
          ...event.user.appMetadata,
          roles: ['rrico-crm']
        }
      }
    };
  }
};
