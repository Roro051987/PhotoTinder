import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as MediaLibrary from "expo-media-library";

type ScreenMode = "gallery" | "quick-delete";

export default function HomeScreen() {
  const [permission, setPermission] = useState<boolean | null>(null);
  const [photos, setPhotos] = useState<MediaLibrary.Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [mode, setMode] = useState<ScreenMode>("gallery");

  // Índice de inicio para eliminación rápida
  const [quickDeleteIndex, setQuickDeleteIndex] = useState(0);

  // Modal opcional para ver una foto grande si más adelante lo quieres reutilizar
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  useEffect(() => {
    loadAllPhotos();
  }, []);

  const sortNewestFirst = (assets: MediaLibrary.Asset[]) => {
    return [...assets].sort((a, b) => {
      const aTime = a.creationTime ?? 0;
      const bTime = b.creationTime ?? 0;
      return bTime - aTime;
    });
  };

  const loadAllPhotos = async () => {
    try {
      setLoading(true);

      const permissionResponse = await MediaLibrary.requestPermissionsAsync();
      const granted = permissionResponse.status === "granted";
      setPermission(granted);

      if (!granted) return;

      const allAssets: MediaLibrary.Asset[] = [];
      let hasNextPage = true;
      let endCursor: string | undefined = undefined;

      while (hasNextPage) {
        const result = await MediaLibrary.getAssetsAsync({
          first: 200,
          after: endCursor,
          mediaType: "photo",
        });

        allAssets.push(...result.assets);
        hasNextPage = result.hasNextPage;
        endCursor = result.endCursor ?? undefined;
      }

      const orderedAssets = sortNewestFirst(allAssets);
      setPhotos(orderedAssets);
      setQuickDeleteIndex(0);
    } catch (error) {
      console.error("Error cargando imágenes:", error);
    } finally {
      setLoading(false);
    }
  };

  const currentPhoto = useMemo(() => {
    if (photos.length === 0) return null;
    if (quickDeleteIndex < 0 || quickDeleteIndex >= photos.length) return null;
    return photos[quickDeleteIndex];
  }, [photos, quickDeleteIndex]);

  const openQuickDeleteFromPhoto = (photoId: string) => {
    const index = photos.findIndex((photo) => photo.id === photoId);
    if (index === -1) return;

    setQuickDeleteIndex(index);
    setMode("quick-delete");
  };

  const handleKeep = () => {
    if (!currentPhoto || processing) return;

    // Solo avanza al siguiente índice
    if (quickDeleteIndex < photos.length - 1) {
      setQuickDeleteIndex((prev) => prev + 1);
    } else {
      // Si era la última, dejamos un estado sin foto actual
      setQuickDeleteIndex(photos.length);
    }
  };

  const deletePhotoById = async (photoId: string) => {
    try {
      const success = await MediaLibrary.deleteAssetsAsync([photoId]);
      return success;
    } catch (error) {
      console.error("Error eliminando imagen:", error);
      return false;
    }
  };

  const handleDeleteFromQuickMode = async () => {
    if (!currentPhoto || processing) return;

    const photoToDelete = currentPhoto;
    const currentIndex = quickDeleteIndex;

    try {
      setProcessing(true);

      setPhotos((prev) => prev.filter((photo) => photo.id !== photoToDelete.id));

      const success = await deletePhotoById(photoToDelete.id);

      if (!success) {
        console.warn("No se pudo eliminar la imagen.");
      }

      // Ajuste de índice:
      // al eliminar la actual, la siguiente ocupa el mismo índice
      setQuickDeleteIndex((prev) => {
        const newLength = photos.length - 1;
        if (newLength <= 0) return 0;
        if (currentIndex >= newLength) return newLength - 1;
        return currentIndex;
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteFromGallery = async (photoId: string) => {
    if (processing) return;

    try {
      setProcessing(true);

      const indexToDelete = photos.findIndex((photo) => photo.id === photoId);

      setPhotos((prev) => prev.filter((photo) => photo.id !== photoId));

      const success = await deletePhotoById(photoId);

      if (!success) {
        console.warn("No se pudo eliminar la imagen.");
      }

      // Si estás en quick delete, hay que corregir el índice
      setQuickDeleteIndex((prev) => {
        const newLength = photos.length - 1;
        if (newLength <= 0) return 0;

        if (indexToDelete < prev) {
          return prev - 1;
        }

        if (prev >= newLength) {
          return newLength - 1;
        }

        return prev;
      });
    } finally {
      setProcessing(false);
    }
  };

  const renderTopMenu = () => (
    <View style={styles.menuContainer}>
      <TouchableOpacity
        style={[
          styles.menuButton,
          mode === "gallery" && styles.menuButtonActive,
        ]}
        onPress={() => setMode("gallery")}
      >
        <Text
          style={[
            styles.menuButtonText,
            mode === "gallery" && styles.menuButtonTextActive,
          ]}
        >
          Galería completa
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.menuButton,
          mode === "quick-delete" && styles.menuButtonActive,
        ]}
        onPress={() => setMode("quick-delete")}
      >
        <Text
          style={[
            styles.menuButtonText,
            mode === "quick-delete" && styles.menuButtonTextActive,
          ]}
        >
          Eliminación rápida
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderGalleryMode = () => (
    <View style={styles.content}>
      <Text style={styles.info}>{photos.length} imágenes</Text>

      <FlatList
        data={photos}
        keyExtractor={(item) => item.id}
        numColumns={3}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <TouchableOpacity onPress={() => openQuickDeleteFromPhoto(item.id)}>
              <Image source={{ uri: item.uri }} style={styles.gridImage} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.deleteButtonSmall, processing && styles.disabledButton]}
              onPress={() => handleDeleteFromGallery(item.id)}
              disabled={processing}
            >
              <Text style={styles.deleteButtonSmallText}>Eliminar</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );

  const renderQuickDeleteMode = () => {
    if (!currentPhoto) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.title}>No quedan imágenes</Text>
          <Text style={styles.info}>
            Ya recorriste todas las imágenes cargadas.
          </Text>

          <TouchableOpacity style={styles.reloadButton} onPress={loadAllPhotos}>
            <Text style={styles.reloadButtonText}>Recargar galería</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.quickContainer}>
        <Text style={styles.info}>
          Imagen {Math.min(quickDeleteIndex + 1, photos.length)} de {photos.length}
        </Text>

        <View style={styles.photoContainer}>
          <Image
            source={{ uri: currentPhoto.uri }}
            style={styles.bigPhoto}
            resizeMode="contain"
          />
        </View>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.keepButton,
              processing && styles.disabledButton,
            ]}
            onPress={handleKeep}
            disabled={processing}
          >
            <Text style={styles.actionButtonText}>Mantener</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.deleteButton,
              processing && styles.disabledButton,
            ]}
            onPress={handleDeleteFromQuickMode}
            disabled={processing}
          >
            <Text style={styles.actionButtonText}>
              {processing ? "Eliminando..." : "Eliminar"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={styles.info}>Cargando todas las imágenes...</Text>
      </SafeAreaView>
    );
  }

  if (permission === false) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>Permiso requerido</Text>
        <Text style={styles.info}>
          Debes permitir acceso a las fotos para usar la app.
        </Text>

        <TouchableOpacity style={styles.reloadButton} onPress={loadAllPhotos}>
          <Text style={styles.reloadButtonText}>Intentar nuevamente</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Gestor de imágenes</Text>
        {renderTopMenu()}
      </View>

      {mode === "gallery" ? renderGalleryMode() : renderQuickDeleteMode()}

      <Modal visible={!!selectedPhoto} animationType="fade">
        <SafeAreaView style={styles.modal}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={() => setSelectedPhoto(null)}
          >
            <Text style={styles.closeText}>Cerrar</Text>
          </TouchableOpacity>

          {selectedPhoto && (
            <Image
              source={{ uri: selectedPhoto }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111",
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#fff",
  },
  info: {
    marginTop: 6,
    fontSize: 14,
    color: "#bbb",
  },
  menuContainer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  menuButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#2a2a2a",
    alignItems: "center",
  },
  menuButtonActive: {
    backgroundColor: "#fff",
  },
  menuButtonText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  menuButtonTextActive: {
    color: "#111",
  },
  content: {
    flex: 1,
    paddingHorizontal: 8,
  },
  list: {
    paddingTop: 8,
    paddingBottom: 16,
  },
  card: {
    width: "33.33%",
    padding: 4,
  },
  gridImage: {
    width: "100%",
    aspectRatio: 1,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: "#222",
  },
  deleteButtonSmall: {
    backgroundColor: "#c62828",
    paddingVertical: 8,
    alignItems: "center",
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
  },
  deleteButtonSmallText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },
  quickContainer: {
    flex: 1,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  photoContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 10,
  },
  bigPhoto: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
    backgroundColor: "#222",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 8,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  keepButton: {
    backgroundColor: "#2e7d32",
  },
  deleteButton: {
    backgroundColor: "#c62828",
  },
  actionButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },
  disabledButton: {
    opacity: 0.6,
  },
  modal: {
    flex: 1,
    backgroundColor: "#000",
  },
  closeButton: {
    padding: 16,
    alignSelf: "flex-end",
  },
  closeText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  fullImage: {
    flex: 1,
    width: "100%",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: "#111",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  reloadButton: {
    marginTop: 16,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
  },
  reloadButtonText: {
    color: "#111",
    fontWeight: "700",
  },
});