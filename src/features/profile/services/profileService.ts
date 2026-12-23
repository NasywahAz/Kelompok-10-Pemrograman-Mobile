import { supabase } from "../../../services/supabase/supabaseClient";

const PROFILE_AVATARS_BUCKET = "profile-avatars";

export interface OwnProfile {
  id: string;
  name: string;
  username: string;
  avatarPath: string | null;
  avatarUrl: string | null;
}

interface OwnProfileRow {
  id: string;
  name: string | null;
  username: string | null;
  avatar_path: string | null;
}

function mapOwnProfile(row: OwnProfileRow): OwnProfile {
  const avatarPath = row.avatar_path?.trim() || null;
  const avatarUrl = avatarPath
    ? supabase.storage.from(PROFILE_AVATARS_BUCKET).getPublicUrl(avatarPath)
        .data.publicUrl
    : null;

  return {
    id: row.id,
    name: row.name?.trim() ?? "",
    username: row.username?.trim() ?? "",
    avatarPath,
    avatarUrl,
  };
}

export async function getOwnProfile(
  authUserId: string,
): Promise<OwnProfile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, username, avatar_path")
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat profil: ${error.message}`);
  }

  return data ? mapOwnProfile(data as OwnProfileRow) : null;
}

export async function updateOwnProfile(
  authUserId: string,
  values: { name: string; username: string; avatarPath?: string },
): Promise<OwnProfile> {
  const updates: {
    name: string;
    username: string;
    avatar_path?: string;
  } = {
    name: values.name,
    username: values.username,
  };
  if (values.avatarPath !== undefined) {
    updates.avatar_path = values.avatarPath;
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("auth_user_id", authUserId)
    .select("id, name, username, avatar_path")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal menyimpan profil: ${error.message}`);
  }
  if (!data) {
    throw new Error("Profil akun tidak ditemukan dan tidak dapat diperbarui.");
  }

  return mapOwnProfile(data as OwnProfileRow);
}
