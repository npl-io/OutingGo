import { pool, query } from '../src/config/db';

async function seedMeetups(): Promise<void> {
  const usersRes = await query<{ id: number; email: string }>(
    `SELECT id, email FROM users WHERE email IN ('user1@test.com', 'user2@test.com', 'user3@test.com') ORDER BY id ASC`,
  );
  const categoriesRes = await query<{ id: number; slug: string }>(
    `SELECT id, slug FROM categories WHERE slug IN ('cafes', 'restaurants')`,
  );
  const venuesRes = await query<{ id: number; category_id: number }>(
    `SELECT id, category_id FROM venues WHERE is_active = TRUE ORDER BY id ASC LIMIT 6`,
  );

  if (usersRes.rows.length < 3 || categoriesRes.rows.length === 0 || venuesRes.rows.length < 2) {
    throw new Error('Run npm run seed and npm run seed:venues before seeding meetups');
  }

  const user1 = usersRes.rows.find((u) => u.email === 'user1@test.com')!;
  const user2 = usersRes.rows.find((u) => u.email === 'user2@test.com')!;
  const user3 = usersRes.rows.find((u) => u.email === 'user3@test.com')!;
  const cafes = categoriesRes.rows.find((c) => c.slug === 'cafes') ?? categoriesRes.rows[0];
  const restaurants =
    categoriesRes.rows.find((c) => c.slug === 'restaurants') ?? categoriesRes.rows[0];

  const futureDate1 = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const futureDate2 = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  await query(
    `INSERT INTO meetups (title, description, leader_id, meeting_time, category_id, objective, status, invite_code, created_by, updated_by)
     VALUES
       ('Weekend Coffee Catchup', 'Afternoon coffee in central HCMC', $1, $4, $5, 'MIN_TOTAL', 'OPEN', 'CAFE2026', $1, $1),
       ('Team Dinner', 'Group dinner meetup', $2, $6, $7, 'MIN_SPREAD', 'CONFIRMED', 'DINE2026', $2, $2)
     ON CONFLICT (invite_code) DO NOTHING`,
    [user1.id, user2.id, user3.id, futureDate1, cafes.id, futureDate2, restaurants.id],
  );

  const meetup1Res = await query<{ id: number }>(
    `SELECT id FROM meetups WHERE invite_code = 'CAFE2026'`,
  );
  const meetup2Res = await query<{ id: number }>(
    `SELECT id FROM meetups WHERE invite_code = 'DINE2026'`,
  );

  const meetup1Id = meetup1Res.rows[0]?.id;
  const meetup2Id = meetup2Res.rows[0]?.id;

  if (meetup1Id) {
    await query(
      `INSERT INTO meetup_participants (meetup_id, user_id, role, status, lat, lng, created_by, updated_by)
       VALUES
         ($1, $2, 'LEADER', 'JOINED', 10.7769, 106.7009, $2, $2),
         ($1, $3, 'MEMBER', 'JOINED', 10.7884, 106.6881, $3, $3),
         ($1, $4, 'MEMBER', 'JOINED', 10.8015, 106.7145, $4, $4)
       ON CONFLICT (meetup_id, user_id) DO NOTHING`,
      [meetup1Id, user1.id, user2.id, user3.id],
    );

    const v1 = venuesRes.rows[0];
    const v2 = venuesRes.rows[1];
    const travel1 = JSON.stringify({ [user1.id]: 420, [user2.id]: 540, [user3.id]: 610 });
    const travel2 = JSON.stringify({ [user1.id]: 510, [user2.id]: 490, [user3.id]: 680 });

    await query(
      `INSERT INTO meetup_candidates (meetup_id, venue_id, rank, total_time_sec, max_sec, spread_sec, travel_times, created_by, updated_by)
       VALUES
         ($1, $2, 1, 1570, 610, 190, $4::jsonb, $6, $6),
         ($1, $3, 2, 1680, 680, 190, $5::jsonb, $6, $6)
       ON CONFLICT (meetup_id, venue_id) DO NOTHING`,
      [meetup1Id, v1.id, v2.id, travel1, travel2, user1.id],
    );

    const candRes = await query<{ id: number }>(
      `SELECT id FROM meetup_candidates WHERE meetup_id = $1 ORDER BY rank ASC LIMIT 1`,
      [meetup1Id],
    );
    const candId = candRes.rows[0]?.id;
    if (candId) {
      await query(
        `INSERT INTO meetup_votes (meetup_id, user_id, candidate_id, created_by, updated_by)
         VALUES ($1, $2, $3, $2, $2)
         ON CONFLICT (meetup_id, user_id) DO NOTHING`,
        [meetup1Id, user2.id, candId],
      );
    }
  }

  if (meetup2Id) {
    const confirmedVenueId = venuesRes.rows[0].id;
    await query(
      `UPDATE meetups SET confirmed_venue_id = $2 WHERE id = $1 AND confirmed_venue_id IS NULL`,
      [meetup2Id, confirmedVenueId],
    );
    await query(
      `INSERT INTO meetup_participants (meetup_id, user_id, role, status, lat, lng, created_by, updated_by)
       VALUES
         ($1, $2, 'LEADER', 'JOINED', 10.7725, 106.6980, $2, $2),
         ($1, $3, 'MEMBER', 'JOINED', 10.7626, 106.6602, $3, $3)
       ON CONFLICT (meetup_id, user_id) DO NOTHING`,
      [meetup2Id, user2.id, user1.id],
    );
  }

  console.log('Meetup seed complete.');
}

async function main(): Promise<void> {
  try {
    await seedMeetups();
  } catch (error) {
    console.error('Meetup seed failed:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
