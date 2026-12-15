import { supabase } from "@/integrations/supabase/client";

type PurchaseVideoArgs = {
  userId: string;
  videoId: string;
  ownerId: string;
  amount: number;
};

export const purchaseVideo = async ({
  userId,
  videoId,
  ownerId,
  amount,
}: PurchaseVideoArgs) => {
  const platformFee = Number((amount * 0.05).toFixed(2));
  const ownerAmount = Number((amount - platformFee).toFixed(2));

  const { error: walletCreateError } = await supabase
    .from("wallets")
    .upsert(
      { user_id: ownerId, currency: "USD", balance: 0, pending_balance: 0, available_balance: 0 },
      { onConflict: "user_id", ignoreDuplicates: true },
    );
  if (walletCreateError) throw walletCreateError;

  const { data: ownerWallet, error: ownerWalletError } = await supabase
    .from("wallets")
    .select("id, balance, available_balance")
    .eq("user_id", ownerId)
    .single();
  if (ownerWalletError) throw ownerWalletError;

  const { data: buyerWallet, error: buyerWalletError } = await supabase
    .from("wallets")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (buyerWalletError) throw buyerWalletError;

  const { error: purchaseError } = await supabase.from("purchases" as any).insert({
    user_id: userId,
    video_id: videoId,
    amount,
    platform_fee: platformFee,
    owner_amount: ownerAmount,
  });

  if (purchaseError) throw purchaseError;

  const balance = Number(ownerWallet.balance || 0) + ownerAmount;
  const availableBalance = Number(ownerWallet.available_balance || ownerWallet.balance || 0) + ownerAmount;
  const { error: creditError } = await supabase
    .from("wallets")
    .update({
      balance,
      available_balance: availableBalance,
    } as any)
    .eq("id", ownerWallet.id);
  if (creditError) throw creditError;

  await supabase.from("transactions").insert({
    amount,
    type: "video_purchase",
    status: "completed",
    from_wallet_id: buyerWallet?.id ?? null,
    to_wallet_id: ownerWallet?.id ?? null,
    commission_amount: platformFee,
    commission_rate: 0.05,
  });

  return {
    platformFee,
    ownerAmount,
  };
};
