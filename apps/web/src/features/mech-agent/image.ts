export interface MechReferenceImage {
  imageBase64: string;
  imageMimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

export async function readMechReferenceImage(file: File): Promise<MechReferenceImage> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Image de référence attendue en PNG, JPEG ou WebP.');
  }
  if (file.size > 1_400_000) throw new Error('Image de référence limitée à 1,4 Mo.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture de l’image impossible.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.split(',')[1];
      if (!base64) {
        reject(new Error('Image Base64 vide.'));
        return;
      }
      resolve({ imageBase64: base64, imageMimeType: file.type as MechReferenceImage['imageMimeType'] });
    };
    reader.readAsDataURL(file);
  });
}
