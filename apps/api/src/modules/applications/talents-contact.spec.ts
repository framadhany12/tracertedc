import { TalentsService } from './talents';

const alumni = (id: bigint, phone: string | null) => ({ id, name: `A${id}`, phone, skills: [], certifications: [], careerEntries: [] });

function setup(opts: { applications?: { alumniId: bigint; status: string }[]; invitations?: { alumniId: bigint; status: string }[] }) {
  const prisma = {
    alumni: { findMany: jest.fn(async () => [alumni(1n, '0811111111'), alumni(2n, '0822222222'), alumni(3n, '0833333333'), alumni(4n, '0844444444')]) },
    jobInvitation: { findMany: jest.fn(async () => (opts.invitations ?? []).map((i) => ({ ...i, jobPostingId: 9n }))) },
    jobApplication: { findMany: jest.fn(async () => (opts.applications ?? []).map((a) => ({ ...a, jobPostingId: 9n }))) },
  };
  return { svc: new TalentsService(prisma as never, {} as never, {} as never, {} as never, {} as never), prisma };
}

describe('cari talenta: nomor WhatsApp hanya untuk kontak yang sudah terbuka', () => {
  it('membuka nomor alumni yang melamar atau menerima undangan; sisanya null', async () => {
    const { svc, prisma } = setup({
      applications: [
        { alumniId: 1n, status: 'reviewed' },
        { alumniId: 4n, status: 'withdrawn' }, // lamaran ditarik tidak membuka kontak
      ],
      invitations: [
        { alumniId: 2n, status: 'accepted' },
        { alumniId: 3n, status: 'sent' },
      ],
    });
    const rows = await svc.search(5n, {} as never);
    const byId = Object.fromEntries(rows.map((r) => [r.id.toString(), r]));
    expect(byId['1']).toMatchObject({ phone: '0811111111', contactUnlocked: true });
    expect(byId['2']).toMatchObject({ phone: '0822222222', contactUnlocked: true });
    expect(byId['3']).toMatchObject({ phone: null, contactUnlocked: false }); // undangan belum diterima
    expect(byId['4']).toMatchObject({ phone: null, contactUnlocked: false, applications: [{ jobPostingId: 9n, status: 'withdrawn' }] });
    // Hanya lamaran ke lowongan perusahaan ini yang dihitung.
    expect(prisma.jobApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ jobPosting: { companyId: 5n } }) }));
  });
});
