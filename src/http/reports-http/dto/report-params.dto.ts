import { IsEthereumAddress, Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { CID } from 'multiformats/cid';
import { ApiProperty } from '@nestjs/swagger';

import { ToChecksumEthAddress } from 'http/common/decorators';

@ValidatorConstraint({ name: 'isCID', async: false })
class IsCIDConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || value.length > 256) {
      return false;
    }

    try {
      CID.parse(value);
      return true;
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'cid must be a valid IPFS CID';
  }
}

export class ReportByVaultParamsDto {
  @ApiProperty({
    name: 'vaultAddress',
    type: String,
    // hoodie example
    example: '0x7228FC874C1D08cAE68a558d7B650fc4862B1DB7',
    description: 'Vault address',
  })
  @IsEthereumAddress()
  @ToChecksumEthAddress()
  vaultAddress: `0x${string}`;
}

export class ReportByCidAndVaultParamsDto {
  @ApiProperty({
    name: 'cid',
    type: String,
    // hoodie example
    example: 'QmfVbCvPxvZsfuSH1dNbtpbs6XLWszQ6nZ9EkujvLjNDco',
    description: 'IPFS CID',
  })
  @Validate(IsCIDConstraint)
  cid: string;

  @ApiProperty({
    name: 'vaultAddress',
    type: String,
    // hoodie example
    example: '0x7228FC874C1D08cAE68a558d7B650fc4862B1DB7',
    description: 'Vault address',
  })
  @IsEthereumAddress()
  @ToChecksumEthAddress()
  vaultAddress: `0x${string}`;
}
