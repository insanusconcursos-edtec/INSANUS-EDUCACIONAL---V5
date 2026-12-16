import { collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from './firebase';
import { toPlainObject, sanitizeData } from './firestoreUtils';
import { Product } from '../types/product';

const COLLECTION_NAME = 'ticto_products';

export const uploadProductCover = async (file: File): Promise<string> => {
  try {
    const extension = file.name.split('.').pop();
    const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;
    const storageRef = ref(storage, `products/covers/${fileName}`);
    
    console.log('Uploading file to:', storageRef.fullPath);
    const metadata = {
      contentType: file.type,
    };
    const snapshot = await uploadBytes(storageRef, file, metadata);
    console.log('Upload successful:', snapshot.metadata.fullPath);
    
    const url = await getDownloadURL(snapshot.ref);
    return url;
  } catch (error) {
    console.error('Detailed Upload error:', error);
    throw error;
  }
};

export const getProducts = async (): Promise<Product[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, COLLECTION_NAME));
    return querySnapshot.docs.map(doc => toPlainObject({
      id: doc.id,
      ...doc.data()
    }) as Product);
  } catch (error) {
    console.error('Error fetching products:', error);
    throw error;
  }
};

export const getProductById = async (productId: string): Promise<Product | null> => {
  if (!productId) return null;
  try {
    const primarySnap = await getDoc(doc(db, COLLECTION_NAME, productId));
    if (primarySnap.exists()) {
      return toPlainObject({
        id: primarySnap.id,
        ...primarySnap.data()
      }) as Product;
    }

    const fallbackSnap = await getDoc(doc(db, 'products', productId));
    if (fallbackSnap.exists()) {
      return toPlainObject({
        id: fallbackSnap.id,
        ...fallbackSnap.data()
      }) as Product;
    }

    return null;
  } catch (error) {
    console.error(`Error fetching product ${productId}:`, error);
    return null;
  }
};

export const getProductByOfferId = async (offerId: string): Promise<{ product: Product, offer: any } | null> => {
  try {
    const products = await getProducts();
    for (const product of products) {
      if (product.offers) {
        const offer = product.offers.find(o => o.id === offerId);
        if (offer) {
          return { product, offer };
        }
      }
    }
    return null;
  } catch (error) {
    console.error('Error finding product by offer ID:', error);
    throw error;
  }
};

export const createProduct = async (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> => {
  try {
    const docRef = await addDoc(collection(db, COLLECTION_NAME), sanitizeData({
      ...product,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }));
    return docRef.id;
  } catch (error) {
    console.error('Error creating product:', error);
    throw error;
  }
};

export const updateProduct = async (id: string, product: Partial<Omit<Product, 'id' | 'createdAt'>>): Promise<void> => {
  try {
    const docRef = doc(db, COLLECTION_NAME, id);
    await updateDoc(docRef, sanitizeData({
      ...product,
      updatedAt: serverTimestamp()
    }));
  } catch (error) {
    console.error('Error updating product:', error);
    throw error;
  }
};

export const deleteProduct = async (id: string): Promise<void> => {
  try {
    const docRef = doc(db, COLLECTION_NAME, id);
    await deleteDoc(docRef);
  } catch (error) {
    console.error('Error deleting product:', error);
    throw error;
  }
};
