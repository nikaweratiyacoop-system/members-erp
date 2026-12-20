import { supabase } from './supabase';

function mapMemberRow(m: any) {
  return {
    id: m.id,
    membershipNo: m.membership_no,
    fullNameEn: m.full_name_en,
    nameWithInitialsEn: m.name_with_initials_en,
    nameWithInitialsSi: m.name_with_initials_si,
    fullNameSi: m.full_name_si,
    fullNameTa: m.full_name_ta,
    nic: m.nic,
    nicMasked: m.nic && m.nic.length > 4 ? `${m.nic.slice(0, -4)}****` : m.nic || '',
    dob: m.dob,
    gender: m.gender,
    civilStatus: m.civil_status,
    address: m.address,
    province: m.province,
    district: m.district,
    divisionalSecretariat: m.divisional_secretariat,
    gnDivision: m.gn_division,
    gnDivisionId: m.gn_division_id,
    pollingStationId: m.polling_station_id,
    pollingStation: m.polling_stations
      ? {
          id: m.polling_stations.id,
          code: m.polling_stations.code,
          name: m.polling_stations.name,
          nameSi: m.polling_stations.name_si,
        }
      : null,
    village: m.village,
    mobile: m.mobile,
    whatsapp: m.whatsapp,
    email: m.email,
    emergencyContact: m.emergency_contact,
    category: m.category,
    status: m.status,
    registrationDate: m.registration_date,
    photoPath: m.photo_path,
    signatureDataUrl: m.signature_data_url,
    thumbprintPath: m.thumbprint_path,
    shareCount: m.share_count ?? 1,
    totalSharesAmount: m.total_shares_amount ?? 0,
    remarks: m.remarks,
    bankName: m.bank_name,
    bankBranch: m.bank_branch,
    bankAccountHolder: m.bank_account_holder,
    bankAccountMasked: m.bank_account_masked,
    lossDate: m.loss_date,
    lossReason: m.loss_reason,
    lossRemarks: m.loss_remarks,
    isUpdatedProfile: Boolean(m.is_updated_profile),
    lastProfileUpdatedAt: m.last_profile_updated_at,
    updatedByUserId: m.updated_by_user_id,
    deletedAt: m.deleted_at,
    activeQrToken: null,
  };
}

export async function supabaseApiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (!supabase) throw new Error('Supabase client not initialized');
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, queryStr = ''] = url.split('?');
  const params = new URLSearchParams(queryStr);

  // 1. Dashboard KPIs
  if (pathname === '/api/dashboard' && method === 'GET') {
    const [{ data: totals }, { data: polling }, { data: gns }, { data: recent }] = await Promise.all([
      supabase.rpc('get_dashboard_totals'),
      supabase.from('polling_stations').select('id, code, name, name_si, is_active').is('deleted_at', null).order('code'),
      supabase.from('gn_divisions').select('id, code, name, name_si, is_active').is('deleted_at', null).order('code').limit(10),
      supabase
        .from('members')
        .select('id, membership_no, full_name_en, full_name_si, nic, gn_division, status, photo_path, registration_date')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    const t = totals || {
      totalMembers: 0,
      activeMembers: 0,
      updatedMembers: 0,
      totalGnDivisions: 0,
      totalPollingStations: 0,
      totalSharesLkr: 0,
      totalShareUnits: 0,
    };

    return {
      metrics: {
        totalMembers: t.totalMembers,
        activeMembers: t.activeMembers,
        inactiveMembers: Math.max(0, t.totalMembers - t.activeMembers),
        pendingApprovals: 0,
        pendingRecommendations: 0,
        pendingApplications: 0,
        newMembers30d: 0,
        updatedProfilesCount: t.updatedMembers,
        notUpdatedMembers: Math.max(0, t.totalMembers - t.updatedMembers),
        verifiedMembers: t.activeMembers,
        lostMembers: 0,
        totalElectoralDivisions: t.totalPollingStations,
        totalGnDivisions: t.totalGnDivisions,
        totalPollingStations: t.totalPollingStations,
        pendingAiReviews: 0,
        totalOfficers: 1,
        activeOfficers: 1,
        totalSharesLkr: t.totalSharesLkr,
        totalShareUnits: t.totalShareUnits,
        smsBalanceLkr: 0,
        remainingCredits: 0,
      },
      topGnDivisions: [],
      byServiceCenter: [],
      byStatus: [{ status: 'ACTIVE', count: t.activeMembers }],
      monthlyRegistrations: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m) => ({
        month: m,
        count: 0,
      })),
      electoralDivisionOverview: (polling || []).map((p: any) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        nameSi: p.name_si,
        isActive: p.is_active,
        memberCount: 0,
        gnDivisionCount: 0,
        pollingStationCount: 1,
      })),
      gnDivisionOverview: (gns || []).map((g: any) => ({
        id: g.id,
        code: g.code,
        name: g.name,
        nameSi: g.name_si,
        isActive: g.is_active,
        memberCount: 0,
      })),
      recentRegistrations: (recent || []).map((r: any) => ({
        id: r.id,
        membershipNo: r.membership_no,
        fullNameEn: r.full_name_en,
        fullNameSi: r.full_name_si,
        nicMasked: r.nic && r.nic.length > 4 ? `${r.nic.slice(0, -4)}****` : r.nic || '',
        gnDivision: r.gn_division,
        serviceCenter: 'Nikaweriya Head Office',
        status: r.status,
        photoPath: r.photo_path,
        registrationDate: r.registration_date,
      })),
      recentlyUpdatedMembers: [],
      recentAiScans: [],
      recentActivities: [],
      recentImports: [],
    } as T;
  }

  // 2. Members List (Server-side pagination & filtering for 100k+ records)
  if (pathname === '/api/members' && method === 'GET') {
    const q = (params.get('q') || '').trim();
    const status = params.get('status') || 'ALL';
    const gnDivision = params.get('gnDivision') || 'ALL';
    const pollingStationId = params.get('pollingStationId') || 'ALL';
    const updatedOnly = params.get('updatedOnly') === 'true';
    const archivedOnly = params.get('archivedOnly') === 'true';
    const page = Math.max(1, Number(params.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(params.get('limit') || 15)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('members')
      .select('*, polling_stations(id, code, name, name_si)', { count: 'exact' });

    query = archivedOnly ? query.not('deleted_at', 'is', null) : query.is('deleted_at', null);
    if (status && status !== 'ALL') query = query.eq('status', status);
    if (gnDivision && gnDivision !== 'ALL') query = query.eq('gn_division', gnDivision);
    if (pollingStationId && pollingStationId !== 'ALL') {
      query = pollingStationId === 'UNASSIGNED' ? query.is('polling_station_id', null) : query.eq('polling_station_id', pollingStationId);
    }
    if (updatedOnly) query = query.eq('is_updated_profile', true);
    if (q) {
      query = query.or(
        `full_name_en.ilike.%${q}%,full_name_si.ilike.%${q}%,membership_no.ilike.%${q}%,nic.ilike.%${q}%,mobile.ilike.%${q}%`
      );
    }

    const { data, count, error } = await query.order('created_at', { ascending: false }).range(from, to);
    if (error) throw new Error(error.message);
    const total = count || 0;
    return {
      items: (data || []).map(mapMemberRow),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      statusCounts: {},
    } as T;
  }

  // 3. Single Member Profile
  const memberMatch = pathname.match(/^\/api\/members\/([^/]+)$/);
  if (memberMatch && method === 'GET') {
    const id = memberMatch[1];
    const [{ data: m, error }, { data: successors }, { data: qrs }, { data: modLogs }] = await Promise.all([
      supabase.from('members').select('*, polling_stations(id, code, name, name_si)').eq('id', id).maybeSingle(),
      supabase.from('member_successors').select('*').eq('member_id', id),
      supabase.from('membership_qr_identifiers').select('*').eq('member_id', id),
      supabase.from('member_modification_logs').select('*').eq('member_id', id).order('created_at', { ascending: false }).limit(50),
    ]);
    if (error || !m) throw new Error(error?.message || 'Member not found.');
    return {
      member: {
        ...mapMemberRow(m),
        assignedOfficer: null,
        successors: (successors || []).map((s: any) => ({
          id: s.id,
          fullName: s.full_name,
          relationship: s.relationship,
          nic: s.nic,
          mobile: s.mobile,
          address: s.address,
          sharePercentage: s.share_percentage,
        })),
        documents: [],
        shareContributions: [],
        qrIdentifiers: (qrs || []).map((q: any) => ({
          id: q.id,
          qrToken: q.qr_token,
          status: q.status,
          issuedAt: q.issued_at,
        })),
        statusHistory: [],
        modificationLogs: (modLogs || []).map((l: any) => ({
          id: l.id,
          fieldName: l.field_name,
          previousValue: l.previous_value,
          newValue: l.new_value,
          changedByName: l.changed_by_name,
          createdAt: l.created_at,
        })),
        applications: [],
      },
    } as T;
  }

  // 4. Mark Profile Updated
  const markMatch = pathname.match(/^\/api\/members\/([^/]+)\/mark-profile-updated$/);
  if (markMatch && method === 'POST') {
    const id = markMatch[1];
    const now = new Date().toISOString();
    const { data: sess } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('members')
      .update({ is_updated_profile: true, last_profile_updated_at: now, updated_by_user_id: sess.user?.id || null })
      .eq('id', id)
      .select('id, is_updated_profile, last_profile_updated_at, updated_by_user_id')
      .single();
    if (error) throw new Error(error.message);
    return {
      ok: true,
      alreadyUpdated: false,
      member: {
        id: data.id,
        isUpdatedProfile: data.is_updated_profile,
        lastProfileUpdatedAt: data.last_profile_updated_at,
        updatedByUserId: data.updated_by_user_id,
      },
    } as T;
  }

  // 5. Polling Divisions & GN Divisions
  if (pathname === '/api/admin-areas/polling-stations' && method === 'GET') {
    const { data, error } = await supabase
      .from('polling_stations')
      .select('id, code, name, name_si, address, is_active')
      .is('deleted_at', null)
      .order('code');
    if (error) throw new Error(error.message);
    return {
      items: (data || []).map((p: any) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        nameSi: p.name_si,
        address: p.address,
        isActive: p.is_active,
        _count: { members: 0, assignedGnDivisions: 0 },
      })),
    } as T;
  }

  if ((pathname === '/api/admin-areas/gn-divisions' || pathname === '/api/master-data/gn-divisions') && method === 'GET') {
    const { data, error } = await supabase
      .from('gn_divisions')
      .select('id, code, name, name_si, polling_station_id, is_active')
      .is('deleted_at', null)
      .order('code');
    if (error) throw new Error(error.message);
    return {
      items: (data || []).map((g: any) => ({
        id: g.id,
        code: g.code,
        name: `${g.code} - ${g.name_si || g.name}`,
        nameSi: g.name_si,
        pollingStationId: g.polling_station_id,
        isActive: g.is_active,
      })),
    } as T;
  }

  // Safe defaults for auxiliary endpoints on static hosting
  if (pathname === '/api/master-data/themes') return { theme: 'fiverr-green' } as T;
  if (pathname === '/api/notifications') return { items: [], unreadCount: 0 } as T;
  return { items: [] } as T;
}
