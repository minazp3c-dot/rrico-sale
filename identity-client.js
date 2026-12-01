import {
  getUser,
  handleAuthCallback,
  login,
  logout,
  onAuthChange,
  signup
} from '@netlify/identity';

window.CRMIdentity = { getUser, handleAuthCallback, login, logout, onAuthChange, signup };
