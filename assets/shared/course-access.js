// Client-side prompt only. Public course files remain directly accessible.
window.courseAccess = (() => {
  'use strict';
  const records = {
  "EF1": [
    "azBDVxnYHAGSL3L7dmSlWw==",
    "X2Z44DBoRpPg16LEmiNPqG4fDdz5RV2x6lhjCdiNFWc="
  ],
  "EF2": [
    "mZsDLe7fQJ2vaOyNgJToWA==",
    "m9fZYIirf2moPORFJHMuO4DayOErBDnBBDSWmvHIvAg="
  ],
  "PP1": [
    "2RFucWF6AjAAhbJ+/Utbpg==",
    "XYMooV26dUFIMcyC7b36/frWeQVUrDtqONmsGN6+vWY="
  ],
  "PP2": [
    "MXfVsdhaxRv5r8f2vF+eAg==",
    "hWPJWluN2YYrqfvjmQofkFJvkJmxyv1yy4YXsN1uynI="
  ],
  "CS1": [
    "XN/v/cY2CNZPob+36Y00Bg==",
    "taB6IEWf/beYjhNP/cJjheF56AxFrh6Vj7GzIervHeQ="
  ],
  "CS2": [
    "kikIAZEBRak8DhFcV+Xntw==",
    "Sz4RHIvimGjSyULfii+PLLdBFTupE6X2oKu/X51YIR4="
  ],
  "EPP1": [
    "tnTSVPEY6IMfTAw4P0VVWw==",
    "BGZqAxBELaH+K9wSEtmDo5sQYFVKwIYkEfTTwB+VFeI="
  ],
  "EPP2": [
    "PIEMthz0M/CR4cRWjNZJlQ==",
    "gxuvmBaIvLH/7wEOBxq8lZAkynie9TAgIpEMgV6O3mg="
  ],
  "HV1": [
    "H7VrYUKIqpVRTU5rIgTPng==",
    "bSG7Sr1HXVulz8Bl4TMJyCTcoKl8MC2YtvUZ54gN61E="
  ],
  "HV2": [
    "76lqS0gJGa0hBg+XsFS9cw==",
    "p2gAduIX5pBx5wnjpUD/Fuv/ZsC70R4aBPo9Z2Vt9Z8="
  ]
};
  const bytes = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  const key = code => 'ag-v2-' + code;
  try {
    sessionStorage.removeItem('ag-student-access');
    for (const code of Object.keys(records)) sessionStorage.removeItem('ag-access-' + code);
  } catch {}
  function unlocked(code) {
    try { return sessionStorage.getItem(key(code)) === records[code][0]; }
    catch { return false; }
  }
  async function check(code, field, error, current = () => true) {
    const value = field.value;
    error.textContent = '';
    try {
      const [salt, expected] = records[code];
      const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(value),
        'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({
        name: 'PBKDF2', salt: bytes(salt), iterations: 600000, hash: 'SHA-256'
      }, material, 256);
      if (!current() || field.value !== value) return false;
      if (btoa(String.fromCharCode(...new Uint8Array(bits))) !== expected) {
        error.textContent = 'Incorrect password | كلمة المرور غير صحيحة';
        field.select();
        return false;
      }
      try { sessionStorage.setItem(key(code), salt); } catch {}
      field.value = '';
      return true;
    } catch {
      if (current()) error.textContent = 'Use HTTPS and a modern browser | يرجى استخدام متصفح حديث واتصال HTTPS';
      return false;
    }
  }
  return { unlocked, check };
})();
