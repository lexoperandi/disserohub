# Assinatura e integridade das releases do disserohub

O instalador clona a tag da release do GitHub e instala na máquina da
banca. A confiança não pode ser só HTTPS + conta GitHub: cada release
carrega na raiz da árvore `release-manifest.json` (versão + hash
SHA-256 canônico dos arquivos, fora `.git`, `node_modules`, `dist` e
os próprios manifesto/assinatura) e `release-manifest.sig`
(assinatura Ed25519 dos bytes do manifesto). O instalador confere os
dois logo após o clone, antes de executar código da árvore nova, e de
novo após o build. Divergência recusa a instalação e preserva a
versão atual.

## Estado atual: fail-safe declarado

Enquanto `RELEASE_PUBLIC_KEY_PEM` em `server/updates/integrity.ts`
estiver vazia:

- manifesto presente é conferido pelo hash; divergência recusa;
- manifesto ausente preserva o comportamento anterior, **sem alegar
  verificação de assinatura**.

Depois que a chave pública for embutida, manifesto e assinatura
válidos passam a ser exigidos das bancas — a partir da release
seguinte à que embute a chave, para nenhuma banca ficar presa numa
versão que ainda não sabe verificar.

## Cerimônia de chave (Bruno)

A chave privada nunca entra neste repositório, na CI nem em chat.

1. No PC, gerar o par Ed25519 fora de qualquer repositório, por
   exemplo com Node:

   ```sh
   node -e "const{generateKeyPairSync}=require('node:crypto');const{publicKey,privateKey}=generateKeyPairSync('ed25519');require('node:fs').writeFileSync('disserohub-release-private.pem',privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});console.log(publicKey.export({type:'spki',format:'pem'}).toString())"
   ```

2. Guardar `disserohub-release-private.pem` no cofre de senhas e/ou
   no PC, com backup. Quem tem a privada assina release que as
   bancas aceitam; perda da chave exige nova cerimônia e nova chave
   pública embutida.
3. Preencher `RELEASE_PUBLIC_KEY_PEM` com a chave pública impressa,
   em PR próprio. A chave pública pode ser pública.
4. A partir daí, cada release é assinada antes de publicar:

   ```sh
   DISSERO_RELEASE_SIGNING_KEY=/caminho/seguro/disserohub-release-private.pem npm run release -- --manifest
   ```

   (ajustar o caminho real) e commitar `release-manifest.json` +
   `release-manifest.sig` na main antes de `npm run release`. O
   script de publicação recusa manifesto que não confere e, com a
   chave embutida, assinatura ausente ou inválida.

## Troca de chave

Se a privada vazar ou for perdida: nova cerimônia, nova chave pública
embutida em PR, e a release seguinte passa a exigir a nova assinatura.
Releases antigas já instaladas não são revalidadas.
