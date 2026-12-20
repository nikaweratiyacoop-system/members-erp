import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { StatusBadge } from '../components/ui';

interface VerifyResult {
  valid: boolean;
  tokenStatus?: string;
  memberStatus?: string;
  membershipNo?: string;
  memberName?: string;
  gnDivision?: string;
  category?: string;
  registrationDate?: string;
  notice?: string;
  message?: string;
}

export function QrVerifyPage() {
  const { token } = useParams();
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    apiFetch<VerifyResult>(`/api/qr/verify/${encodeURIComponent(token)}`)
      .then(setResult)
      .catch((e) => setResult({ valid: false, message: e.message }))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-light-surface flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-5 text-center">
        <div className="flex flex-col items-center gap-2">
          <img src={`${import.meta.env.BASE_URL}assets/official-emblem.png`} alt="Nikaweriya Cooperative Society" className="w-16 h-16 rounded-full border-2 border-soft-gold p-1 bg-white" />
          <h1 className="font-headline text-title-lg text-light-primary">Membership QR Verification</h1>
          <span className="font-mono text-body-sm text-light-on-surface-variant">{token}</span>
        </div>

        {loading ? (
          <p className="text-body-md">Verifying token...</p>
        ) : result?.valid ? (
          <div className="p-4 rounded-lg bg-success-container border border-success text-on-success-container flex flex-col gap-2 text-left">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md">VERIFIED ACTIVE MEMBER</span>
              <StatusBadge status={result.memberStatus || 'ACTIVE'} />
            </div>
            <div className="font-headline text-title-md">{result.memberName}</div>
            <div className="font-mono text-body-sm">Member No: {result.membershipNo}</div>
            <div className="font-body text-body-sm">Division: {result.gnDivision}</div>
            <div className="font-body text-body-sm">Category: {result.category}</div>
            <div className="font-mono text-body-sm">Member Since: {result.registrationDate}</div>
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-light-error-container border border-light-error text-light-on-error-container">
            <p className="font-label text-label-md">Verification Failed / Inactive</p>
            <p className="font-body text-body-sm mt-1">{result?.message || 'This QR token is revoked, expired, or invalid.'}</p>
          </div>
        )}

        <p className="font-body text-body-sm text-light-on-surface-variant">
          {result?.notice || 'Nikaweriya Cooperative Society official verification portal. Confidential NIC and financial data are never exposed.'}
        </p>
        <Link to="/dashboard" className="font-label text-label-md text-light-primary hover:underline">
          Return to Cooperative ERP
        </Link>
      </div>
    </div>
  );
}
