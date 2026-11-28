/**
 * Thin re-export layer around `@solana/spl-token` so the rest of the app has a
 * single import site for SPL token helpers.
 */
export {
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
